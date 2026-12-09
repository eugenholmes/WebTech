const express = require("express");
const Role = require("../models/Role");
const User = require("../models/User");
const Permission = require("../models/Permission");
const { authenticate, requirePermission } = require("../middleware/auth");
const { missingPermissions } = require("../utils/rbac");
const {
  fail,
  detail,
  notAllowedFields,
  isObjectId,
  parsePaging,
  parseSort,
  escapeRegex,
  pageMeta,
  roleView,
  userView,
} = require("../utils/http");

const router = express.Router();
router.use(authenticate);

// Số người dùng (chưa bị xóa) đang mang role
const countUsers = (roleId) => User.countDocuments({ roles: roleId, status: { $ne: "deleted" } });

// Kiểm tra mảng mã quyền: đúng kiểu và tồn tại trong danh mục
async function checkPermissionList(perms) {
  if (!Array.isArray(perms) || !perms.every((p) => typeof p === "string"))
    return {
      status: 400, code: "VALIDATION_ERROR", message: "Dữ liệu đầu vào không hợp lệ.",
      details: [detail("permissions", "INVALID_TYPE", "permissions phải là mảng mã quyền.")],
    };
  const known = new Set((await Permission.find({ code: { $in: perms } })).map((p) => p.code));
  const unknown = perms.filter((p) => !known.has(p));
  if (unknown.length)
    return {
      status: 400, code: "PERMISSION_NOT_FOUND", message: "Danh sách quyền chứa mã quyền không tồn tại.",
      details: [...new Set(unknown)].map((p) => detail("permissions", "NOT_FOUND", `Quyền '${p}' không tồn tại.`)),
    };
  return null;
}

// Middleware nạp role theo :roleId
async function loadRole(req, res, next) {
  const { roleId } = req.params;
  const role = isObjectId(roleId) ? await Role.findById(roleId) : null;
  if (!role) return fail(res, 404, "ROLE_NOT_FOUND", "Không tìm thấy vai trò.");
  req.role = role;
  next();
}

// R1: GET /roles — Danh sách vai trò (tìm kiếm, sắp xếp, phân trang, kèm userCount)
router.get("/", requirePermission("roles:read"), async (req, res) => {
  const q = req.query;
  const details = [];
  const { page, limit } = parsePaging(q, details);
  const sort = parseSort(q.sort || "name", ["name", "code", "createdAt"], details);
  if (q.q !== undefined && String(q.q).trim().length < 2) {
    details.push(detail("q", "MIN_LENGTH", "Từ khóa tìm kiếm tối thiểu 2 ký tự."));
  }
  if (details.length) {
    return fail(res, 400, "INVALID_QUERY_PARAMETER", "Tham số truy vấn không hợp lệ.", details);
  }

  const filter = {};
  if (q.q) {
    const re = { $regex: escapeRegex(String(q.q).trim()), $options: "i" };
    filter.$or = [{ name: re }, { code: re }];
  }

  const [roles, totalItems] = await Promise.all([
    Role.find(filter).sort({ ...sort, _id: 1 }).skip((page - 1) * limit).limit(limit),
    Role.countDocuments(filter),
  ]);
  const counts = await Promise.all(roles.map((r) => countUsers(r._id)));
  const data = roles.map((r, i) => roleView(r, counts[i]));
  res.json({ data, meta: pageMeta(page, limit, totalItems) });
});

// R2: POST /roles — Tạo vai trò mới
router.post("/", requirePermission("roles:create"), async (req, res) => {
  const body = req.body || {};
  const details = notAllowedFields(body, ["code", "name", "description", "permissions"]);
  if (details.length) {
    return fail(res, 400, "VALIDATION_ERROR", "Dữ liệu đầu vào không hợp lệ.", details);
  }

  const perms = body.permissions === undefined ? [] : body.permissions;
  const permErr = await checkPermissionList(perms);
  if (permErr) {
    return fail(res, permErr.status, permErr.code, permErr.message, permErr.details);
  }

  const uniquePerms = [...new Set(perms)];
  const missing = missingPermissions(uniquePerms, req.permissions);
  if (missing.length) {
    return fail(
      res,
      403,
      "PRIVILEGE_ESCALATION",
      `Không thể cấp quyền mà bạn không có: ${missing.join(", ")}.`
    );
  }

  if (body.code && (await Role.exists({ code: String(body.code).trim() }))) {
    return fail(res, 409, "ROLE_CODE_EXISTS", "Mã vai trò đã tồn tại.");
  }

  const role = await Role.create({
    code: body.code,
    name: body.name,
    description: body.description ?? null,
    isSystem: false,
    permissions: uniquePerms,
  });

  res.status(201).location(`${req.baseUrl}/${role._id}`).json(roleView(role, 0));
});

// R3: GET /roles/:roleId — Chi tiết vai trò
router.get("/:roleId", requirePermission("roles:read"), loadRole, async (req, res) => {
  const userCount = await countUsers(req.role._id);
  res.json(roleView(req.role, userCount));
});

// R4: PATCH /roles/:roleId — Sửa tên, mô tả (không cho sửa code, isSystem, permissions)
router.patch("/:roleId", requirePermission("roles:update"), loadRole, async (req, res) => {
  const body = req.body || {};
  const details = notAllowedFields(body, ["name", "description"]);
  if (details.length) {
    return fail(res, 400, "VALIDATION_ERROR", "Dữ liệu đầu vào không hợp lệ.", details);
  }

  for (const k of ["name", "description"]) {
    if (k in body) req.role[k] = body[k];
  }
  await req.role.save();
  const userCount = await countUsers(req.role._id);
  res.json(roleView(req.role, userCount));
});

// R5: DELETE /roles/:roleId — Xóa vai trò (chặn role hệ thống & role đang dùng)
router.delete("/:roleId", requirePermission("roles:delete"), loadRole, async (req, res) => {
  if (req.role.isSystem) {
    return fail(res, 409, "SYSTEM_ROLE_PROTECTED", "Không thể xóa vai trò hệ thống.");
  }
  const used = await countUsers(req.role._id);
  if (used > 0) {
    return fail(res, 409, "ROLE_IN_USE", `Không thể xóa vai trò đang được gán cho ${used} người dùng.`);
  }
  await req.role.deleteOne();
  res.status(204).end();
});

// RP1: GET /roles/:roleId/permissions — Xem danh sách quyền chi tiết của vai trò
router.get("/:roleId/permissions", requirePermission("roles:read"), loadRole, async (req, res) => {
  const items = await Permission.find({ code: { $in: req.role.permissions } }).sort({ resource: 1, code: 1 });
  const data = items.map((p) => ({
    code: p.code,
    resource: p.resource,
    action: p.action,
    description: p.description,
  }));
  res.json({ data, meta: { totalItems: data.length } });
});

// RP2: PUT /roles/:roleId/permissions — Thay toàn bộ bộ quyền của vai trò
router.put("/:roleId/permissions", requirePermission("roles:update"), loadRole, async (req, res) => {
  const body = req.body || {};
  const details = notAllowedFields(body, ["permissions"]);
  if (details.length) {
    return fail(res, 400, "VALIDATION_ERROR", "Dữ liệu đầu vào không hợp lệ.", details);
  }

  if (req.role.isSystem) {
    return fail(res, 409, "SYSTEM_ROLE_PROTECTED", "Không thể thay đổi bộ quyền của vai trò hệ thống.");
  }

  const permErr = await checkPermissionList(body.permissions);
  if (permErr) {
    return fail(res, permErr.status, permErr.code, permErr.message, permErr.details);
  }

  const nextPerms = [...new Set(body.permissions)];
  const prevSet = new Set(req.role.permissions);
  const nextSet = new Set(nextPerms);
  const added = nextPerms.filter((p) => !prevSet.has(p));
  const removed = req.role.permissions.filter((p) => !nextSet.has(p));
  const missing = missingPermissions([...added, ...removed], req.permissions);
  if (missing.length) {
    return fail(
      res,
      403,
      "PRIVILEGE_ESCALATION",
      `Không thể thêm/bớt quyền mà bạn không có: ${missing.join(", ")}.`
    );
  }

  req.role.permissions = nextPerms;
  await req.role.save();
  const userCount = await countUsers(req.role._id);
  res.json(roleView(req.role, userCount));
});

// Mở rộng (+ điểm): GET /roles/:roleId/users — Danh sách người dùng đang mang vai trò
router.get("/:roleId/users", requirePermission("roles:read"), loadRole, async (req, res) => {
  const details = [];
  const { page, limit } = parsePaging(req.query, details);
  if (details.length) {
    return fail(res, 400, "INVALID_QUERY_PARAMETER", "Tham số truy vấn không hợp lệ.", details);
  }
  const filter = { roles: req.role._id, status: { $ne: "deleted" } };
  const [items, totalItems] = await Promise.all([
    User.find(filter).sort({ createdAt: -1, _id: 1 }).skip((page - 1) * limit).limit(limit).populate("roles"),
    User.countDocuments(filter),
  ]);
  res.json({ data: items.map(userView), meta: pageMeta(page, limit, totalItems) });
});

module.exports = router;
