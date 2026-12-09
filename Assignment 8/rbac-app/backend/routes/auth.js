const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const { authenticate } = require("../middleware/auth");
const { fail, detail, notAllowedFields, userView } = require("../utils/http");

const router = express.Router();
const ACCESS_TTL = Number(process.env.ACCESS_TOKEN_TTL || 3600);
const PASSWORD_RE = /^(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;

router.post("/auth/tokens", async (req, res) => {
  const { grantType, email, password } = req.body || {};
  const details = [];
  if (grantType !== "password") details.push(detail("grantType", "UNSUPPORTED", "grantType phải là 'password'."));
  if (!email) details.push(detail("email", "REQUIRED", "Thiếu email."));
  if (!password) details.push(detail("password", "REQUIRED", "Thiếu mật khẩu."));
  if (details.length) return fail(res, 400, "VALIDATION_ERROR", "Dữ liệu đầu vào không hợp lệ.", details);

  const user = await User.findOne({ email: String(email).trim().toLowerCase(), status: { $ne: "deleted" } })
    .select("+passwordHash");
  const ok = user && (await bcrypt.compare(String(password), user.passwordHash));
  if (!ok) return fail(res, 401, "INVALID_CREDENTIALS", "Email hoặc mật khẩu không đúng.");
  // TODO: tài khoản locked -> 403 ACCOUNT_LOCKED
  if (user.status === "locked") return fail(res, 403, "ACCOUNT_LOCKED", "Tài khoản đã bị khóa. Vui lòng liên hệ quản trị viên.");

  user.lastLoginAt = new Date();
  await user.save();

  const accessToken = jwt.sign({ sub: String(user._id) }, process.env.JWT_SECRET, { expiresIn: ACCESS_TTL });
  res.set("Cache-Control", "no-store");
  res.json({ tokenType: "Bearer", accessToken, expiresIn: ACCESS_TTL });
});

router.get("/me", authenticate, (req, res) => {
  res.json({ ...userView(req.user), permissions: [...req.permissions].sort() });
});

router.patch("/me", authenticate, async (req, res) => {
  const body = req.body || {};
  const details = notAllowedFields(body, ["fullName", "phone"]);
  if (details.length) {
    return fail(res, 400, "VALIDATION_ERROR", "Dữ liệu đầu vào không hợp lệ.", details);
  }
  for (const k of ["fullName", "phone"]) {
    if (k in body) req.user[k] = body[k];
  }
  await req.user.save();
  res.json({ ...userView(req.user), permissions: [...req.permissions].sort() });
});

router.put("/me/password", authenticate, async (req, res) => {
  const body = req.body || {};
  const details = notAllowedFields(body, ["currentPassword", "newPassword"]);
  if (!body.currentPassword) {
    details.push(detail("currentPassword", "REQUIRED", "Vui lòng nhập mật khẩu hiện tại."));
  }
  if (!body.newPassword) {
    details.push(detail("newPassword", "REQUIRED", "Vui lòng nhập mật khẩu mới."));
  } else if (!PASSWORD_RE.test(body.newPassword)) {
    details.push(
      detail("newPassword", "WEAK_PASSWORD", "Mật khẩu mới tối thiểu 8 ký tự, có chữ hoa, chữ số và ký tự đặc biệt.")
    );
  }
  if (details.length) {
    return fail(res, 400, "VALIDATION_ERROR", "Dữ liệu đầu vào không hợp lệ.", details);
  }

  const user = await User.findById(req.user._id).select("+passwordHash");
  const ok = await bcrypt.compare(String(body.currentPassword), user.passwordHash);
  if (!ok) {
    return fail(res, 401, "INVALID_CREDENTIALS", "Mật khẩu hiện tại không đúng.");
  }

  user.passwordHash = await bcrypt.hash(body.newPassword, 10);
  await user.save();
  res.status(204).end();
});

module.exports = router;
