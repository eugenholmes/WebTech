const express = require("express");
const bcrypt = require("bcryptjs");
const User = require("../models/User");
const Role = require("../models/Role");
const { authenticate, requirePermission } = require("../middleware/auth");
const { missingPermissions, isLastSuperAdmin } = require("../utils/rbac");
const { fail, detail, notAllowedFields, isObjectId, parsePaging, parseSort,
  escapeRegex, pageMeta, userView, roleSummary } = require("../utils/http");

const router = express.Router();
router.use(authenticate); // mọi endpoint dưới đây đều cần đăng nhập

// Middleware nạp user theo :userId (bỏ qua user đã xóa mềm)
async function loadUser(req, res, next) {
  const { userId } = req.params;
  const user = isObjectId(userId)
    ? await User.findOne({ _id: userId, status: { $ne: "deleted" } }).populate("roles")
    : null;
  if (!user) return fail(res, 404, "USER_NOT_FOUND", "Không tìm thấy người dùng.");
  req.target = user;
  next();
}

// TODO: loadRole tương tự, trả 404 ROLE_NOT_FOUND
async function loadRole(req, res, next) {
  const { roleId } = req.params;
  const role = isObjectId(roleId) 
    ? await Role.findById(roleId)
    : null;
  if (!role) return fail(res, 404, "ROLE_NOT_FOUND", "Không tim thầy vai trò")
  req.role = role;
  next();
}

// U1: GET /users — Danh sách (tìm kiếm, lọc, sắp xếp, phân trang)
router.get("/", requirePermission("users:read"), async (req, res) => { /* 2.3 */
  const q = req.query;
  const details = [];
  const { page, limit } = parsePaging(q, details);
  const sort = parseSort(q.sort || "-createdAt", ["fullName", "email", "createdAt", "lastLoginAt"], details);
  if (q.status && !["active", "locked"].includes(q.status))
    details.push(detail("status", "INVALID_VALUE", "status phải là active hoặc locked."));
  // TODO: kiểm tra roleId (ObjectId hợp lệ) và q (tối thiểu 2 ký tự)
  if (q.roleId && !isObjectId(q.roleId)) {
    details.push(detail("roleId", "INVALID_VALUE", "roleId khong hop le"));
  }
  if (q.q !== undefined && String(q.q).trim().length < 2) {
    details.push(detail("q", "MIN_LENGTH", "Tu khoa tim kiem toi thieu 2 ky tu"));
  }
  if (details.length) return fail(res, 400, "INVALID_QUERY_PARAMETER", "Tham số truy vấn không hợp lệ.", details);

  const filter = { status: q.status || { $ne: "deleted" } };
  if (q.roleId) filter.roles = q.roleId;            // mảng chứa phần tử roleId
  if (q.q) {
    const re = { $regex: escapeRegex(String(q.q).trim()), $options: "i" };
    filter.$or = [{ fullName: re }, { email: re }];
  }

  const [items, totalItems] = await Promise.all([
    User.find(filter).sort({ ...sort, _id: 1 }).skip((page - 1) * limit).limit(limit).populate("roles"),
    User.countDocuments(filter),
  ]);
  res.json({ data: items.map(userView), meta: pageMeta(page, limit, totalItems) });
});

// U2: POST /users — Tạo người dùng
const PASSWORD_RE = /^(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;

router.post("/", requirePermission("users:create"), async (req, res) => { /* 2.4 */
  const body = req.body || {};
  // 1. Allow-list: chỉ nhận các trường này
  const details = notAllowedFields(body, ["email", "fullName", "phone", "password", "roleIds"]);
  if (!body.password) details.push(detail("password", "REQUIRED", "Mật khẩu không được để trống."));
  else if (!PASSWORD_RE.test(body.password)) details.push(detail("password", "WEAK_PASSWORD", "Mật khẩu tối thiểu 8 ký tự, có chữ hoa, chữ số và ký tự đặc biệt."));
  // TODO: roleIds (nếu có) phải là mảng ObjectId hợp lệ
  if (body.roleIds !== undefined && (!Array.isArray(body.roleIds) || !body.roleIds.every(isObjectId))) {
    details.push(detail("roleIds", "INVALID_VALUE", "roleIds phai la mang ObjectId hop le"));
  }
  if (details.length) return fail(res, 400, "VALIDATION_ERROR", "Dữ liệu đầu vào không hợp lệ.", details);

  // 2. Vai trò: có roleIds -> cần roles:assign, mọi role phải tồn tại, không vượt quyền người gọi
  let roles = [];
  const roleIds = [...new Set(body.roleIds || [])];
  if (roleIds.length) {
    if (!req.permissions.has("roles:assign")) return fail(res, 403, "FORBIDDEN", "Gán role khi tạo người dùng cần quyền roles:assign.");
    roles = await Role.find({ _id: { $in: roleIds } });
    if (roles.length !== roleIds.length) return fail(res, 400, "ROLE_NOT_FOUND", "Có role không tồn tại trong roleIds.");
    // TODO: dùng missingPermissions(...) -> 403 PRIVILEGE_ESCALATION
    const missing = missingPermissions(roles.flatMap((r) => r.permissions), req.permissions);
    if (missing.length) {
      return fail(res, 403, "PRIVILEGE_ESCALATION", "user dang gan quyen ngoai pham vi");
    }
  } else {
    roles = await Role.find({ code: "member" }); // mặc định
  }

  // 3. Email trùng -> 409 (kiểm tra trước để trả lỗi rõ ràng; unique index là lưới an toàn)
  if (body.email && (await User.exists({ email: String(body.email).trim().toLowerCase() })))
    return fail(res, 409, "EMAIL_ALREADY_EXISTS", "Email đã được sử dụng.");

  // 4. Tạo – lỗi validation của schema được error handler chuyển thành 400
  const user = await User.create({
    email: body.email,
    fullName: body.fullName,
    phone: body.phone ?? null,
    passwordHash: await bcrypt.hash(body.password, 10),
    roles: roles.map((r) => r._id),
  });
  await user.populate("roles");
  res.status(201).location(`${req.baseUrl}/${user._id}`).json(userView(user));
});

// U3: GET /users/:userId — Chi tiết
router.get("/:userId", requirePermission("users:read"), loadUser, (req, res) => res.json(userView(req.target)));

// U4: PATCH /users/:userId — Cập nhật một phần, khóa/mở khóa
router.patch("/:userId", requirePermission("users:update"), loadUser, async (req, res) => { /* 2.5 */
  const body = req.body || {};
  const details = notAllowedFields(body, ["email", "fullName", "phone", "status"]);
  if (body.status !== undefined && !["active", "locked"].includes(body.status)) {
    details.push(detail("status", "INVALID_VALUE", "status phải là active hoặc locked."));
  }

  if (details.length) {
    return fail(res, 400, "VALIDATION_ERROR", "Dữ liệu đầu vào không hợp lệ.", details);
  }

  if (body.status && body.status === "locked"){
    if (String(req.target._id) === String(req.user._id))
      return fail(res, 403, "SELF_ACTION_FORBIDDEN", "Không thể tự khóa tài khoản của chính mình.");
    if (await isLastSuperAdmin(req.target)){
      return fail(res, 409, "LAST_SUPER_ADMIN", "Không thể khóa quản trị viên tối cao hoạt động cuối cùng.");
    }     
  }

  if (body.email !== undefined) {
    const newEmail = String(body.email).trim().toLowerCase();
    if (newEmail !== req.target.email && (await User.exists({ email: newEmail }))) {
      return fail(res, 409, "EMAIL_ALREADY_EXISTS", "Email đã được sử dụng.");
    }
  }

  const user = req.target;
  // Gợi ý bước 5 — không ghi null cho trường thiếu
  for (const k of ["fullName", "phone", "email", "status"]) if (k in body) user[k] = body[k];
  await user.save(); // save() chạy lại validator của schema
  res.json(userView(user));
});

// U5: DELETE /users/:userId — Xóa mềm
router.delete("/:userId", requirePermission("users:delete"), loadUser, async (req, res) => { /* 2.6 */
  if (String(req.target._id) === String(req.user._id))
    return fail(res, 403, "SELF_ACTION_FORBIDDEN", "Không thể tự xóa tài khoản của chính mình.");
  if (await isLastSuperAdmin(req.target)){
    return fail(res, 409, "LAST_SUPER_ADMIN", "Không thể xóa quản trị viên tối cao hoạt động cuối cùng.");
  }     
  req.target.status = "deleted";
  await req.target.save();
  res.status(204).end();
});

// UR1: GET /users/:userId/roles — Vai trò của người dùng
router.get("/:userId/roles", requirePermission("users:read"), loadUser, (req, res) => { /* TODO */
  const data = (req.target.roles || []).map(roleSummary);
  res.json({ data, meta: { totalItems: data.length } });
});

// PUT /users/:userId/roles/:roleId — idempotent
router.put("/:userId/roles/:roleId", requirePermission("roles:assign"), loadUser, loadRole, async (req, res) => { /* 2.7 */
  const missing = missingPermissions(req.role.permissions, req.permissions);
  if (missing.length)
    return fail(res, 403, "PRIVILEGE_ESCALATION", `Không thể gán role '${req.role.code}' vì bạn không có quyền: ${missing.join(", ")}.`);
  await User.updateOne({ _id: req.target._id }, { $addToSet: { roles: req.role._id } }); // không tạo bản trùng
  res.status(204).end();
});

// UR3: DELETE /users/:userId/roles/:roleId — Gỡ vai trò (idempotent)
router.delete("/:userId/roles/:roleId", requirePermission("roles:assign"), loadUser, loadRole, async (req, res) => { /* 2.7 */
  if (String(req.target._id) === String(req.user._id)) {
    return fail(res, 403, "SELF_ACTION_FORBIDDEN", "Không thể tự gỡ vai trò của chính mình.");
  }
  const missing = missingPermissions(req.role.permissions, req.permissions);
  if (missing.length) {
    return fail(res, 403, "PRIVILEGE_ESCALATION", `Không thể gỡ role '${req.role.code}' vì bạn không có quyền: ${missing.join(", ")}.`);
  }
  
  if (req.role.code === "super-admin" && (await isLastSuperAdmin(req.target))) {
    return fail(res, 409, "LAST_SUPER_ADMIN", "Không thể gỡ vai trò super-admin của quản trị viên hoạt động cuối cùng.");
  }
  await User.updateOne({ _id: req.target._id }, { $pull: { roles: req.role._id } });
  res.status(204).end();
});

// Mở rộng (+ điểm): GET /users/:userId/permissions — Quyền hiệu lực & nguồn gốc từ vai trò
router.get("/:userId/permissions", requirePermission("users:read"), loadUser, (req, res) => {
  const sourceMap = new Map();
  for (const role of req.target.roles || []) {
    if (!role || !role.code) continue;
    const summary = roleSummary(role);
    for (const perm of role.permissions || []) {
      if (!sourceMap.has(perm)) sourceMap.set(perm, []);
      sourceMap.get(perm).push(summary);
    }
  }
  const data = [...sourceMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([code, roles]) => ({ code, roles }));
  res.json({ data, meta: { totalItems: data.length } });
});

module.exports = router;
