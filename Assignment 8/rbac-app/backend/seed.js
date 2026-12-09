require("dotenv").config();
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const Permission = require("./models/Permission");
const Role = require("./models/Role");
const User = require("./models/User");

const PERMISSIONS = [
  ["users:read", "Xem danh sách và chi tiết người dùng"],
  ["users:create", "Tạo người dùng"],
  ["users:update", "Sửa thông tin, khóa/mở khóa người dùng"],
  ["users:delete", "Xóa người dùng"],
  ["roles:read", "Xem role và quyền của role"],
  ["roles:create", "Tạo role"],
  ["roles:update", "Sửa role, thay bộ quyền của role"],
  ["roles:delete", "Xóa role"],
  ["roles:assign", "Gán / gỡ role cho người dùng"],
  ["permissions:read", "Xem danh mục quyền"],
].map(([code, description]) => ({ code, resource: code.split(":")[0], action: code.split(":")[1], description }));

const ROLES = [
  {
    code: "super-admin",
    name: "Quản trị viên tối cao",
    description: "Toàn quyền quản trị hệ thống",
    isSystem: true,
    permissions: PERMISSIONS.map((p) => p.code),
  },
  // TODO: user-manager, auditor, member theo ma trận ở mục II.1.5
  {
    code: "user-manager",
    name: "Quản lý người dùng",
    description: "Quản lý danh sách, thông tin và gán vai trò cho người dùng",
    isSystem: true,
    permissions: ["users:read", "users:create", "users:update", "roles:read", "roles:assign", "permissions:read"],
  },
  {
    code: "auditor",
    name: "Kiểm toán viên",
    description: "Chỉ xem danh sách người dùng, vai trò và danh mục quyền",
    isSystem: true,
    permissions: ["users:read", "roles:read", "permissions:read"],
  },
  {
    code: "member",
    name: "Thành viên",
    description: "Người dùng thông thường, chỉ xem hồ sơ cá nhân",
    isSystem: true,
    permissions: [],
  },
  // Vai trò tự tạo theo yêu cầu Mục 1.11
  {
    code: "tester",
    name: "Người kiểm thử",
    description: "Kiểm thử phân quyền: chỉ xem vai trò và danh mục quyền",
    isSystem: false,
    permissions: ["roles:read", "permissions:read"],
  },
];

// TODO: dữ liệu THẬT theo yêu cầu "Dữ liệu tối thiểu" (mục 1.11)
const USERS = [
  // 1. Bản thân ở vị trí đầu tiên, vai trò super-admin
  { email: "20235269@sis.hust.edu.vn", fullName: "Nguyễn Tuấn Bảo", phone: "+84123456789", password: "Admin@2026", roles: ["super-admin"] },

  // 2. Thành viên nhóm BTL (ít nhất 1 user-manager, 1 auditor)
  { email: "20235299@sis.hust.edu.vn", fullName: "Hà Tuấn Dũng", phone: "+849471062938", password: "User#2026", roles: ["user-manager"] },
  { email: "20235407@sis.hust.edu.vn", fullName: "Nguyễn Kim Tùng Quân", phone: "+849471062939", password: "User#2026", roles: ["auditor"] },

  // 3. Các bạn ngồi xung quanh (member + 1 người mang vai trò tự tạo)
  { email: "Phu@sis.hust.edu.vn", fullName: "Trần Anh Phú", phone: "+84748294051", password: "User#2026", roles: ["member"] },
  { email: "My@sis.hust.edu.vn", fullName: "Hoàng Hà My", phone: "+84748294052", password: "User#2026", roles: ["member"] },
  { email: "Nhung@sis.hust.edu.vn", fullName: "Lê Hồng Nhung", phone: null, password: "User#2026", roles: ["member", "tester"] },

  // 4. Bốn tài khoản riêng để giảng viên kiểm tra
  { email: "Teacher.admin@hust.edu.vn", fullName: "Nguyễn Mạnh Tuấn Super Admin", phone: null, password: "Teacher#2026", roles: ["super-admin"] },
  { email: "Teacher.manager@hust.edu.vn", fullName: "Nguyễn Mạnh Tuấn User Manager", phone: null, password: "Teacher#2026", roles: ["user-manager"] },
  { email: "Teacher.auditor@hust.edu.vn", fullName: "Nguyễn Mạnh Tuấn Auditor", phone: null, password: "Teacher#2026", roles: ["auditor"] },
  { email: "Teacher.member@hust.edu.vn", fullName: "Nguyễn Mạnh Tuấn Member", phone: null, password: "Teacher#2026", roles: ["member"] },
];

(async () => {
  await mongoose.connect(process.env.MONGODB_URI);
  await Promise.all([Permission.deleteMany({}), Role.deleteMany({}), User.deleteMany({})]);
  await Promise.all([Permission.init(), Role.init(), User.init()]); // tạo unique index

  await Permission.insertMany(PERMISSIONS);
  const roles = await Role.insertMany(ROLES);
  const roleId = Object.fromEntries(roles.map((r) => [r.code, r._id]));

  for (const u of USERS) {
    await User.create({
      email: u.email,
      fullName: u.fullName,
      phone: u.phone ?? null,
      passwordHash: await bcrypt.hash(u.password, 10),
      roles: u.roles.map((code) => roleId[code]),
    });
  }

  console.log(`Đã tạo ${PERMISSIONS.length} quyền, ${roles.length} role, ${USERS.length} người dùng.`);
  await mongoose.disconnect();
})();
