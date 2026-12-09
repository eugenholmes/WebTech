const { useState, useEffect, useCallback, useRef, useId } = React;
const { api, getToken, setToken, getAuthRevision } = window.RbacApi;

const can = (me, permission) => me.permissions.includes(permission);
const sameId = (a, b) => String(a) === String(b);
const overScope = (me, role) => role.permissions.some((code) => !can(me, code));
const emailPattern = /^(?=[^@]{1,64}@)[a-z\d!#$%&'*+\/=?^_`{|}~-]+(?:\.[a-z\d!#$%&'*+\/=?^_`{|}~-]+)*@(?:[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?\.)+[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?$/i;
const phonePattern = /^\+[1-9]\d{7,14}$/;
const passwordPattern = /^(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9\s]).{8,}$/;
const roleCodePattern = /^[a-z][a-z0-9-]{2,49}$/;
const statusLabels = { active: "Hoạt động", locked: "Đã khóa", deleted: "Đã xóa" };
const resourceLabels = { users: "Người dùng", roles: "Vai trò", permissions: "Danh mục quyền" };
const reportError = (notify, error) => {
  if (error.status !== 401 && error.code !== "CANCELED") notify("error", error.message);
};

function Icon({ name, size = 20 }) {
  const paths = {
    shield: "M12 22s7-3 7-9V6l-7-3-7 3v7c0 6 7 9 7 9z M9 12l2 2 4-4",
    users: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M20 21v-2a4 4 0 0 0-3-3.9 M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0z M17 3a4 4 0 0 1 0 8",
    person: "M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0z",
    logout: "M10 17l5-5-5-5 M15 12H3 M13 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6",
    plus: "M12 5v14 M5 12h14",
    search: "m21 21-4.35-4.35 M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0z",
    right: "m9 18 6-6-6-6",
    left: "m15 18-6-6 6-6",
    close: "m6 6 12 12 M18 6 6 18",
    check: "m5 12 4 4L19 6",
    alert: "M12 8v5 M12 16h.01 M22 12A10 10 0 1 1 2 12a10 10 0 0 1 20 0z",
  };
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>;
}

function Brand() {
  return <div className="brand"><span className="brand-icon"><Icon name="shield" size={23} /></span>
    <div><strong>Quản lý người dùng &amp; phân quyền</strong><span>RBAC console</span></div>
  </div>;
}

function Toast({ toast, onClose }) {
  if (!toast) return null;
  return <div className={`toast ${toast.type}`} role={toast.type === "error" ? "alert" : "status"}>
    <Icon name={toast.type === "error" ? "alert" : "check"} />
    <span>{toast.text}</span>
    <button type="button" className="icon-button" aria-label="Đóng thông báo" onClick={onClose}><Icon name="close" size={17} /></button>
  </div>;
}

function Field({ label, error, multiline, hint, ...props }) {
  const id = useId();
  const Input = multiline ? "textarea" : "input";
  return <div className="field">
    <label htmlFor={id}>{label}</label>
    <Input id={id} aria-invalid={error ? true : undefined}
      aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined} {...props} />
    {hint && <small className="muted" id={`${id}-hint`}>{hint}</small>}
    {error && <small className="field-error" id={`${id}-error`}>{error}</small>}
  </div>;
}

function Dialog({ title, description, busy, onClose, onSubmit, children, submitLabel = "Lưu", submitDisabled = false }) {
  const ref = useRef(null);
  const titleId = useId();
  const descriptionId = useId();
  useEffect(() => {
    const dialog = ref.current;
    const previous = document.activeElement;
    dialog.showModal();
    return () => {
      dialog.close();
      if (previous?.isConnected) previous.focus();
    };
  }, []);
  return <dialog ref={ref} aria-labelledby={titleId} aria-describedby={description ? descriptionId : undefined}
    onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}
    onClick={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <form noValidate onSubmit={(event) => { event.preventDefault(); if (!busy && !submitDisabled) onSubmit(); }}>
      <div className="dialog-header"><div><h2 id={titleId}>{title}</h2>
        {description && <p id={descriptionId}>{description}</p>}</div>
        <button type="button" className="icon-button" aria-label="Đóng hộp thoại" onClick={onClose} disabled={busy}><Icon name="close" /></button>
      </div>
      <fieldset className="dialog-body" disabled={busy}>{children}</fieldset>
      <div className="dialog-actions">
        <button type="button" onClick={onClose} disabled={busy}>Hủy</button>
        <button className="primary" type="submit" disabled={busy || submitDisabled}>{busy ? "Đang lưu…" : submitLabel}</button>
      </div>
    </form>
  </dialog>;
}

function formError(error, fields, conflictFields = {}) {
  const errors = {};
  const other = [];
  if (error.status === 400) {
    for (const detail of error.details) {
      const field = String(detail.field ?? "").split(/[.\[]/, 1)[0];
      const text = detail.message || detail.issue || error.message;
      if (fields.includes(field)) errors[field] = [errors[field], text].filter(Boolean).join(" ");
      else other.push(text);
    }
  }
  const conflictField = conflictFields[error.code];
  if (conflictField) errors[conflictField] = error.message;
  return { errors, summary: other.join(" ") || (Object.keys(errors).length ? "" : error.message) };
}

function useRemote(load, notify, enabled = true) {
  const [state, setState] = useState(null);
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision((value) => value + 1), []);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    async function run() {
      try {
        const result = await load(controller.signal);
        if (!controller.signal.aborted) setState({ load, revision, result });
      } catch (error) {
        if (controller.signal.aborted) return;
        setState({ load, revision, error });
        reportError(notify, error);
      }
    }
    void run();
    return () => controller.abort();
  }, [load, notify, enabled, revision]);
  const current = enabled && state?.load === load && state?.revision === revision ? state : null;
  return { result: current?.result, error: current?.error, loading: enabled && !current, refresh };
}

function usePagedList(path, params, setPage, notify) {
  const { page, limit } = params;
  const query = JSON.stringify(params);
  const load = useCallback(async (signal) => {
    const { data } = await api.get(path, { params: JSON.parse(query), signal });
    return data;
  }, [path, query]);
  const remote = useRemote(load, notify);
  const totalPages = remote.result ? Math.max(1, remote.result.meta.totalPages) : 1;
  useEffect(() => {
    if (remote.result && page > totalPages) setPage(totalPages);
  }, [remote.result, page, totalPages, setPage]);
  return {
    ...remote,
    loading: remote.loading || Boolean(remote.result && page > totalPages),
    rows: remote.result?.data ?? [],
    meta: remote.result?.meta ?? { page, limit, totalItems: 0, totalPages: 0 },
  };
}

async function loadRoleCatalog(signal) {
  const request = async (page) => (await api.get("/roles", { params: { page, limit: 100, sort: "name" }, signal })).data;
  const first = await request(1);
  const rest = await Promise.all(Array.from({ length: Math.max(0, first.meta.totalPages - 1) }, (_, index) => request(index + 2)));
  return [...first.data, ...rest.flatMap((page) => page.data)];
}

async function loadPermissions(signal) {
  const { data } = await api.get("/permissions", { signal });
  return data.data;
}

function LoginPage({ onLogin }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    if (!email.trim() || !password) return setError("Vui lòng nhập email và mật khẩu.");
    if (!emailPattern.test(email.trim())) return setError("Email không đúng định dạng.");
    setBusy(true);
    setError("");
    try {
      await onLogin(email.trim().toLowerCase(), password);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return <main className="login-page">
    <div className="login-shell">
      <section className="login-banner" aria-label="Quản lý người dùng và phân quyền">
        <Brand />
        <div className="banner-mark" aria-hidden="true"><Icon name="shield" size={124} /></div>
        <div className="banner-copy">
          <p className="eyebrow">Kiểm soát truy cập theo vai trò</p>
          <h2>Đúng người.<br /> Đúng quyền.</h2>
          <p>Quản lý tài khoản, vai trò và quyền truy cập từ một nơi.</p>
        </div>
      </section>
      <section className="login-panel">
        <div className="login-content">
          <p className="eyebrow accent">Tài khoản</p>
          <h1>Đăng nhập</h1>
          <p className="muted login-intro">Dùng email và mật khẩu của bạn để tiếp tục.</p>
          <form onSubmit={submit} noValidate className="login-form">
            <Field label="Email" name="email" type="email" autoComplete="username" placeholder="ten@vidu.vn" value={email}
              disabled={busy} onChange={(event) => { setEmail(event.target.value); setError(""); }} required />
            <Field label="Mật khẩu" name="password" type="password" autoComplete="current-password" value={password}
              disabled={busy} onChange={(event) => { setPassword(event.target.value); setError(""); }} required />
            {error && <p className="notice error" role="alert"><Icon name="alert" size={18} />{error}</p>}
            <button className="primary login-button" type="submit" disabled={busy}>
              {busy ? "Đang đăng nhập…" : "Đăng nhập"}<Icon name="right" size={18} />
            </button>
          </form>
        </div>
      </section>
    </div>
  </main>;
}

function RoleBadges({ roles }) {
  if (!roles.length) return <span className="muted">Chưa có vai trò</span>;
  return <div className="chips">{roles.map((role) => <span className="badge" key={role.id}>{role.name}</span>)}</div>;
}

function StatusBadge({ status }) {
  return <span className={`badge status ${status}`}><span aria-hidden="true" />{statusLabels[status] ?? status}</span>;
}

function PageHeading({ kicker, title, description, action }) {
  return <header className="page-heading"><div>
    <p className="eyebrow accent">{kicker}</p><h1>{title}</h1><p className="muted">{description}</p>
  </div>{action}</header>;
}

function SearchBar({ onSearch, placeholder }) {
  const [input, setInput] = useState("");
  const changed = useRef(false);
  useEffect(() => {
    if (!changed.current) return;
    const timer = setTimeout(() => onSearch(input.trim()), 400);
    return () => clearTimeout(timer);
  }, [input, onSearch]);
  return <label className="search"><Icon name="search" size={18} />
    <input aria-label="Tìm kiếm" type="search" placeholder={placeholder} value={input}
      onChange={(event) => { changed.current = true; setInput(event.target.value); }} />
  </label>;
}

function Pagination({ meta, limit, onPage, onLimit, loading }) {
  const totalPages = Math.max(1, meta.totalPages);
  const page = Math.min(meta.page, totalPages);
  const first = meta.totalItems ? (page - 1) * meta.limit + 1 : 0;
  const last = Math.min(page * meta.limit, meta.totalItems);
  return <footer className="pagination">
    <span className="muted">{loading ? "Đang tải…" : <>Hiển thị <strong>{first}–{last}</strong> trên <strong>{meta.totalItems}</strong></>}</span>
    <div className="page-controls">
      <label className="page-size">Dòng/trang <select value={limit} onChange={(event) => onLimit(Number(event.target.value))}>
        {[5, 10, 20].map((value) => <option key={value}>{value}</option>)}
      </select></label>
      <button type="button" className="icon-button" aria-label="Trang trước" onClick={() => onPage(page - 1)} disabled={loading || page <= 1}><Icon name="left" size={17} /></button>
      <span className="page-number">Trang {page}/{totalPages}</span>
      <button type="button" className="icon-button" aria-label="Trang tiếp theo" onClick={() => onPage(page + 1)} disabled={loading || page >= totalPages}><Icon name="right" size={17} /></button>
    </div>
  </footer>;
}

function TableState({ list, columns, empty }) {
  const text = list.loading ? "Đang tải dữ liệu…" : list.error ? list.error.message : empty;
  return <tr><td className="table-state" colSpan={columns}>{text}
    {list.error && <button className="retry-button" type="button" onClick={list.refresh}>Thử lại</button>}
  </td></tr>;
}

function RoleOptions({ roles, selected, onChange, me, selfRoles = [], disabled = false }) {
  if (!roles.length) return <p className="muted">Không có vai trò để chọn.</p>;
  return <div className="choice-list">{roles.map((role) => {
    const id = String(role.id);
    const outOfScope = !Array.isArray(role.permissions) || overScope(me, role);
    const self = selfRoles.includes(id);
    return <label className="choice" key={id}>
      <input type="checkbox" checked={selected.includes(id)} disabled={disabled || outOfScope || self}
        onChange={(event) => onChange(id, event.target.checked)} />
      <span><strong>{role.name}</strong><small>{role.code}{role.permissions ? ` · ${role.permissions.length} quyền` : " · Không có trong danh mục"}</small>
        {outOfScope && role.permissions && <small className="choice-note">Vượt quyền của bạn</small>}
        {self && <small className="choice-note">Không thể tự gỡ</small>}
      </span>
    </label>;
  })}</div>;
}

function UserModal({ user, catalog, me, notify, onClose, onChanged, refreshLists, reloadMe }) {
  const creating = !user;
  const [form, setForm] = useState({ email: user?.email ?? "", fullName: user?.fullName ?? "", phone: user?.phone ?? "", password: "" });
  const [selected, setSelected] = useState([]);
  const [errors, setErrors] = useState({});
  const [summary, setSummary] = useState("");
  const [busy, setBusy] = useState(false);
  const showRoles = creating && can(me, "roles:assign");
  const selectableRoles = showRoles && can(me, "roles:read") ? (catalog.result ?? []) : [];
  const grantableRoleIds = new Set(selectableRoles.filter((role) => !overScope(me, role)).map((role) => String(role.id)));
  const unavailableRoles = selected.some((id) => !grantableRoleIds.has(id));

  function update(event) {
    const { name, value } = event.target;
    setForm((previous) => ({ ...previous, [name]: value }));
    setErrors((previous) => ({ ...previous, [name]: "" }));
  }

  async function save() {
    setSummary("");
    const clean = { email: form.email.trim().toLowerCase(), fullName: form.fullName.trim(), phone: form.phone.trim() || null };
    const password = form.password;
    const invalid = {};
    if (!emailPattern.test(clean.email)) invalid.email = "Email không đúng định dạng.";
    if (clean.fullName.length < 2 || clean.fullName.length > 100) invalid.fullName = "Họ tên phải có từ 2 đến 100 ký tự.";
    if (clean.phone && !phonePattern.test(clean.phone)) invalid.phone = "Dùng định dạng quốc tế, ví dụ +84912345678.";
    if (creating && (!passwordPattern.test(password) || new TextEncoder().encode(password).byteLength > 72)) {
      invalid.password = "Cần ít nhất 8 ký tự, gồm chữ hoa, chữ số và ký tự đặc biệt; tối đa 72 byte.";
    }
    setErrors(invalid);
    if (Object.keys(invalid).length || unavailableRoles) return;
    setBusy(true);
    try {
      if (creating) {
        await api.post("/users", { ...clean, password, ...(selected.length ? { roleIds: selected } : {}) });
      } else {
        const changed = Object.fromEntries(Object.entries(clean).filter(([key, value]) => value !== (user[key] ?? null)));
        if (!Object.keys(changed).length) return onClose();
        await api.patch(`/users/${user.id}`, changed);
        if (sameId(user.id, me.id)) await reloadMe({ fresh: true });
      }
      if (getToken()) notify("success", creating ? "Đã tạo người dùng." : "Đã cập nhật người dùng.");
      onChanged();
    } catch (error) {
      if (error.status === 404) refreshLists();
      if (error.status === 401 || error.code === "CANCELED") return;
      const { errors: fields, summary: message } = formError(error, ["email", "fullName", "phone", "password", "roleIds"], { EMAIL_ALREADY_EXISTS: "email" });
      setErrors(fields);
      setSummary(message);
    } finally {
      setBusy(false);
    }
  }

  return <Dialog title={creating ? "Thêm người dùng" : "Sửa người dùng"} description={creating ? "Tạo tài khoản mới và chọn vai trò nếu cần." : user.email}
    busy={busy} onClose={onClose} onSubmit={save} submitDisabled={unavailableRoles}>
    <Field label="Email *" name="email" type="email" autoComplete="off" value={form.email} error={errors.email} onChange={update} required />
    <Field label="Họ tên *" name="fullName" autoComplete="off" value={form.fullName} error={errors.fullName} onChange={update} required maxLength={100} />
    <Field label="Số điện thoại" name="phone" type="tel" autoComplete="off" placeholder="+84912345678" value={form.phone} error={errors.phone} onChange={update} />
    {creating && <Field label="Mật khẩu *" name="password" type="password" autoComplete="new-password" value={form.password}
      error={errors.password} onChange={update} hint="Ít nhất 8 ký tự, gồm chữ hoa, chữ số và ký tự đặc biệt." required />}
    {showRoles && <fieldset className="choices"><legend>Vai trò <span className="muted">(không bắt buộc)</span></legend>
      {!can(me, "roles:read") ? <p className="muted">Cần quyền xem danh mục vai trò để chọn.</p>
        : catalog.loading ? <p className="muted">Đang tải vai trò…</p>
        : catalog.error ? <p className="field-error">{catalog.error.message}</p>
        : <RoleOptions roles={catalog.result ?? []} me={me} selected={selected}
          onChange={(id, checked) => { setSelected((old) => checked ? [...old, id] : old.filter((value) => value !== id)); setErrors((old) => ({ ...old, roleIds: "" })); }} />}
      {errors.roleIds && <p className="field-error">{errors.roleIds}</p>}
    </fieldset>}
    {unavailableRoles && <div className="notice error" role="alert">
      <span>Một số vai trò đã chọn không còn khả dụng. Hãy kiểm tra hoặc xác nhận bỏ các vai trò đó trước khi lưu.</span>
      <button type="button" onClick={() => setSelected((current) => current.filter((id) => grantableRoleIds.has(id)))}
        disabled={busy || (showRoles && can(me, "roles:read") && catalog.loading)}>Bỏ vai trò không khả dụng</button>
    </div>}
    {summary && <p className="notice error" role="alert">{summary}</p>}
  </Dialog>;
}

function RoleAssignModal({ user, catalog, me, notify, onClose, refreshLists, reloadMe }) {
  const [initial, setInitial] = useState([]);
  const [selected, setSelected] = useState([]);
  const [failures, setFailures] = useState([]);
  const [busy, setBusy] = useState(false);
  const self = sameId(user.id, me.id);
  const load = useCallback(async (signal) => (await api.get(`/users/${user.id}/roles`, { signal })).data.data, [user.id]);
  const current = useRemote(load, notify);
  useEffect(() => {
    if (current.result) {
      const ids = current.result.map((role) => String(role.id));
      setInitial(ids);
      setSelected(ids);
    }
  }, [current.result]);
  useEffect(() => { if (current.error?.status === 404) refreshLists(); }, [current.error, refreshLists]);
  const catalogRoles = catalog.result ?? [];
  const roles = [...catalogRoles, ...(current.result ?? []).filter((role) => !catalogRoles.some((item) => sameId(item.id, role.id)))];

  async function save() {
    const operations = [];
    for (const role of catalogRoles) {
      if (overScope(me, role)) continue;
      const id = String(role.id);
      if (selected.includes(id) && !initial.includes(id)) operations.push({ id, name: role.name, adding: true });
      else if (!self && initial.includes(id) && !selected.includes(id)) operations.push({ id, name: role.name, adding: false });
    }
    if (!operations.length) return onClose();
    setBusy(true);
    setFailures([]);
    try {
      const results = await Promise.allSettled(operations.map(({ id, adding }) => {
        const url = `/users/${user.id}/roles/${id}`;
        return adding ? api.put(url) : api.delete(url);
      }));
      const saved = new Set(initial);
      const failed = [];
      results.forEach((result, index) => {
        const { id, name, adding } = operations[index];
        if (result.status === "fulfilled") {
          if (adding) saved.add(id);
          else saved.delete(id);
        } else if (result.reason.status !== 401) {
          failed.push(`Không thể ${adding ? "gán" : "gỡ"} "${name}": ${result.reason.message}`);
        }
      });
      refreshLists(results.some((result) => result.status === "rejected" && result.reason.status === 404));
      if (self && results.some((result) => result.status === "fulfilled")) await reloadMe({ fresh: true });
      setInitial([...saved]);
      if (!getToken()) return;
      if (failed.length) {
        setFailures(failed);
        notify("error", `Đã lưu ${operations.length - failed.length}/${operations.length} thay đổi. Xem chi tiết trong hộp thoại.`);
      } else {
        notify("success", `Đã cập nhật vai trò cho ${user.fullName}.`);
        onClose();
      }
    } finally {
      setBusy(false);
    }
  }

  return <Dialog title={`Vai trò của ${user.fullName}`} description="Chọn các vai trò sẽ được gán cho tài khoản."
    busy={busy} onClose={onClose} onSubmit={save} submitDisabled={current.loading || !!current.error || catalog.loading || !!catalog.error}>
    {(current.loading || catalog.loading) ? <p className="muted">Đang tải vai trò…</p>
      : (current.error || catalog.error) ? <p className="notice error" role="alert">{(current.error || catalog.error).message}</p>
      : <RoleOptions roles={roles} selected={selected} me={me} selfRoles={self ? initial : []}
        onChange={(id, checked) => setSelected((old) => checked ? [...old, id] : old.filter((value) => value !== id))} />}
    {failures.length > 0 && <div className="notice error failure-list" role="alert">
      <p>Các thay đổi sau không lưu được:</p><ul>{failures.map((text, index) => <li key={index}>{text}</li>)}</ul>
    </div>}
  </Dialog>;
}

function UserTable({ list, me, busy, onEdit, onAssign, onToggle, onDelete }) {
  const edit = can(me, "users:update");
  const assign = can(me, "roles:assign") && can(me, "roles:read");
  const remove = can(me, "users:delete");
  return <div className="table-wrap" tabIndex="0" role="region" aria-label="Bảng người dùng">
    <table className="users-table">
      <thead><tr><th scope="col">STT</th><th scope="col">Họ tên</th><th scope="col">Email</th><th scope="col">Vai trò</th>
        <th scope="col">Trạng thái</th><th scope="col">Thao tác</th></tr></thead>
      <tbody>{list.loading || !list.rows.length ? <TableState list={list} columns={6} empty="Không tìm thấy người dùng." />
        : list.rows.map((user, index) => {
          const self = sameId(user.id, me.id);
          return <tr key={user.id}>
            <td className="serial">{(list.meta.page - 1) * list.meta.limit + index + 1}</td>
            <th scope="row">{user.fullName}{self && <small className="self"> (bạn)</small>}</th>
            <td className="email">{user.email}</td><td><RoleBadges roles={user.roles} /></td><td><StatusBadge status={user.status} /></td>
            <td><div className="row-actions">
              {edit && <button type="button" disabled={busy} onClick={() => onEdit(user)}>Sửa</button>}
              {assign && <button type="button" disabled={busy} onClick={() => onAssign(user)}>Vai trò</button>}
              {edit && <button type="button" disabled={busy || self} onClick={() => onToggle(user)}>{user.status === "locked" ? "Mở khóa" : "Khóa"}</button>}
              {remove && <button type="button" className="danger" disabled={busy || self} onClick={() => onDelete(user)}>Xóa</button>}
              {!edit && !assign && !remove && <span className="muted">—</span>}
            </div></td>
          </tr>;
        })}</tbody>
    </table>
  </div>;
}

function UsersPage({ me, notify, reloadMe }) {
  const [q, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [status, setStatus] = useState("");
  const [roleId, setRoleId] = useState("");
  const [modal, setModal] = useState(null);
  const [busy, setBusy] = useState(false);
  const readRoles = can(me, "roles:read");
  const catalog = useRemote(loadRoleCatalog, notify, readRoles);
  const validRoleId = readRoles && roleId && (!catalog.result || catalog.result.some((role) => sameId(role.id, roleId))) ? roleId : "";
  const list = usePagedList("/users", { page, limit, sort: "-createdAt", ...(q ? { q } : {}), ...(status ? { status } : {}), ...(validRoleId ? { roleId: validRoleId } : {}) }, setPage, notify);
  const activeModal = modal && ((modal.kind === "add" && can(me, "users:create")) || (modal.kind === "edit" && can(me, "users:update"))
    || (modal.kind === "assign" && readRoles && can(me, "roles:assign"))) ? modal : null;
  useEffect(() => { if (modal && !activeModal) setModal(null); }, [modal, activeModal]);
  useEffect(() => { if (roleId && !validRoleId) { setRoleId(""); setPage(1); } }, [roleId, validRoleId]);
  const changeSearch = useCallback((text) => { setQuery(text.length >= 2 ? text : ""); setPage(1); }, []);
  const refreshLists = useCallback((refreshCatalog = false) => {
    list.refresh();
    if (refreshCatalog) catalog.refresh();
  }, [list.refresh, catalog.refresh]);
  const close = () => setModal(null);
  const saved = () => { close(); refreshLists(); };

  async function mutate(user, deleting) {
    if (busy || sameId(user.id, me.id)) return;
    if (deleting && !window.confirm(`Bạn có chắc muốn xóa "${user.fullName}"?`)) return;
    const status = user.status === "locked" ? "active" : "locked";
    setBusy(true);
    try {
      if (deleting) await api.delete(`/users/${user.id}`);
      else await api.patch(`/users/${user.id}`, { status });
      notify("success", deleting ? "Đã xóa người dùng." : status === "locked" ? "Đã khóa tài khoản." : "Đã mở khóa tài khoản.");
      refreshLists();
    } catch (error) {
      reportError(notify, error);
      if (error.status === 404) refreshLists();
    } finally {
      setBusy(false);
    }
  }

  return <>
    <PageHeading kicker="Quản trị truy cập" title="Người dùng" description="Tìm, cập nhật và quản lý quyền truy cập của các tài khoản."
      action={can(me, "users:create") && <button type="button" className="primary" onClick={() => setModal({ kind: "add" })}><Icon name="plus" size={18} />Thêm người dùng</button>} />
    <section className="panel" aria-label="Danh sách người dùng">
      <div className="toolbar">
        <SearchBar onSearch={changeSearch} placeholder="Tìm theo họ tên, email (từ 2 ký tự)" />
        <label className="filter">Trạng thái <select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
          <option value="">Tất cả</option><option value="active">Hoạt động</option><option value="locked">Đã khóa</option>
        </select></label>
        {readRoles && <label className="filter">Vai trò <select value={validRoleId} disabled={catalog.loading || !!catalog.error}
          onChange={(event) => { setRoleId(event.target.value); setPage(1); }}>
          <option value="">{catalog.loading ? "Đang tải…" : catalog.error ? "Không tải được" : "Tất cả"}</option>
          {(catalog.result ?? []).map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}
        </select></label>}
        {readRoles && catalog.error && <button type="button" onClick={catalog.refresh}>Tải lại vai trò</button>}
      </div>
      <UserTable list={list} me={me} busy={busy} onEdit={(user) => setModal({ kind: "edit", user })}
        onAssign={(user) => setModal({ kind: "assign", user })} onToggle={(user) => mutate(user, false)} onDelete={(user) => mutate(user, true)} />
      <Pagination meta={list.meta} limit={limit} onPage={setPage} loading={list.loading} onLimit={(value) => { setLimit(value); setPage(1); }} />
    </section>
    {activeModal?.kind === "assign" && <RoleAssignModal user={activeModal.user} me={me} catalog={catalog} notify={notify}
      onClose={close} refreshLists={refreshLists} reloadMe={reloadMe} />}
    {activeModal && activeModal.kind !== "assign" && <UserModal user={activeModal.user} me={me} catalog={catalog} notify={notify}
      onClose={close} onChanged={saved} refreshLists={refreshLists} reloadMe={reloadMe} />}
  </>;
}

function PermissionList({ permissions, selected, onChange, me, isSystem }) {
  const groups = new Map();
  for (const permission of permissions) {
    const group = groups.get(permission.resource) ?? [];
    group.push(permission);
    groups.set(permission.resource, group);
  }
  if (!groups.size) return <p className="muted">Danh mục chưa có quyền nào.</p>;
  return <div className="permission-groups">{[...groups].map(([resource, group]) =>
    <fieldset key={resource} className="permission-group"><legend>{resourceLabels[resource] ?? resource}</legend>
      {group.map((permission) => {
        const missing = !can(me, permission.code);
        return <label key={permission.code} className="choice">
          <input type="checkbox" checked={selected.includes(permission.code)} disabled={isSystem || missing}
            onChange={(event) => onChange(permission.code, event.target.checked)} />
          <span><strong className="mono">{permission.code}</strong>
            {permission.description && <small>{permission.description}</small>}
            {missing && <small className="choice-note">Vượt quyền của bạn</small>}
          </span>
        </label>;
      })}
    </fieldset>)}</div>;
}

function RoleModal({ role, catalog, me, notify, onClose, onChanged, refreshList, reloadMe }) {
  const creating = !role;
  const [baseline, setBaseline] = useState(role);
  const [stale, setStale] = useState(false);
  const [form, setForm] = useState({ code: "", name: role?.name ?? "", description: role?.description ?? "" });
  const [selected, setSelected] = useState(role?.permissions ?? []);
  const [errors, setErrors] = useState({});
  const [summary, setSummary] = useState("");
  const [busy, setBusy] = useState(false);
  const readPermissions = can(me, "permissions:read");
  const isSystem = role?.isSystem ?? false;
  const original = baseline?.permissions ?? [];
  const editable = new Set((readPermissions && !isSystem ? (catalog.result ?? []) : [])
    .map((item) => item.code).filter((item) => can(me, item)));
  const changed = [...original.filter((code) => !selected.includes(code)), ...selected.filter((code) => !original.includes(code))];
  const unavailablePermissions = changed.some((code) => !editable.has(code));

  function update(event) {
    const { name, value } = event.target;
    setForm((previous) => ({ ...previous, [name]: value }));
    setErrors((previous) => ({ ...previous, [name]: "" }));
  }

  async function save() {
    setSummary("");
    const code = form.code.trim();
    const clean = { name: form.name.trim(), description: form.description.trim() };
    const invalid = {};
    if (creating && !roleCodePattern.test(code)) invalid.code = "Dùng 3–50 ký tự: bắt đầu bằng chữ thường, sau đó là chữ thường, số hoặc dấu gạch ngang.";
    if (clean.name.length < 2 || clean.name.length > 100) invalid.name = "Tên vai trò phải có từ 2 đến 100 ký tự.";
    setErrors(invalid);
    if (Object.keys(invalid).length || unavailablePermissions) return;
    const permissions = selected;
    const expectedAuthRevision = getAuthRevision();
    const sameSession = () => Boolean(getToken()) && getAuthRevision() === expectedAuthRevision;
    if (!sameSession()) return;
    const request = { expectedAuthRevision };
    let metadataSaved = false;
    let permissionsSaved = false;
    setBusy(true);
    try {
      if (creating) await api.post("/roles", { code, ...clean, permissions }, request);
      else {
        const changes = Object.fromEntries(Object.entries(clean).filter(([key, value]) => value !== (baseline[key] ?? "")));
        const changedPermissions = changed.length > 0;
        if (!Object.keys(changes).length && !changedPermissions) return onClose();
        if (Number.isSafeInteger(baseline.permissionsVersion)) {
          const headers = { "If-Match": `"permissions-${baseline.permissionsVersion}"` };
          await api.patch(`/roles/${role.id}/settings`,
            { ...changes, ...(changedPermissions ? { permissions } : {}) }, { ...request, headers });
        } else {
          // Compatibility with the exercise's mock API, which does not advertise a revision.
          if (Object.keys(changes).length) {
            await api.patch(`/roles/${role.id}`, changes, request);
            if (!sameSession()) return;
            metadataSaved = true;
            setBaseline((previous) => ({ ...previous, ...changes }));
          }
          if (changedPermissions) {
            await api.put(`/roles/${role.id}/permissions`, { permissions }, request);
            permissionsSaved = true;
          }
        }
      }
      if (!sameSession()) return;
      await reloadMe({ fresh: true });
      if (!sameSession()) return;
      notify("success", creating ? "Đã tạo vai trò." : "Đã cập nhật vai trò.");
      onChanged();
    } catch (error) {
      if (!sameSession() || error.code === "CANCELED") return;
      const conflict = error.status === 412 || error.status === 428;
      if (conflict) setStale(true);
      if (metadataSaved || permissionsSaved || conflict || error.status === 404) refreshList();
      if (metadataSaved || permissionsSaved) await reloadMe({ fresh: true });
      if (!sameSession() || error.status === 401) return;
      const { errors: fields, summary: message } = formError(error, ["code", "name", "description", "permissions"], { ROLE_CODE_EXISTS: "code" });
      setErrors(fields);
      setSummary([metadataSaved && "Tên và mô tả đã được lưu. Danh sách quyền chưa được cập nhật.", message].filter(Boolean).join(" "));
    } finally {
      setBusy(false);
    }
  }

  return <Dialog title={creating ? "Thêm vai trò" : "Sửa vai trò"} description={creating ? "Đặt tên và chọn quyền cho vai trò mới." : `Mã vai trò: ${role.code}`}
    busy={busy} onClose={onClose} onSubmit={save} submitDisabled={stale || unavailablePermissions || (readPermissions && catalog.loading)}>
    {creating && <Field label="Mã vai trò *" name="code" value={form.code} onChange={update} error={errors.code} placeholder="vi-du-tro-giang" maxLength={50} required />}
    <Field label="Tên vai trò *" name="name" value={form.name} onChange={update} error={errors.name} maxLength={100} required />
    <Field label="Mô tả" name="description" value={form.description} onChange={update} error={errors.description} multiline rows={2} maxLength={2000} />
    <fieldset className="choices"><legend>Quyền</legend>
      {isSystem && <p className="muted">Không thể thay đổi quyền của vai trò hệ thống.</p>}
      {!readPermissions ? <p className="muted">Bạn không có quyền xem danh mục quyền. {creating ? "Vai trò mới sẽ chưa có quyền." : "Quyền hiện tại được giữ nguyên."}</p>
        : catalog.loading ? <p className="muted">Đang tải danh mục quyền…</p>
        : catalog.error ? <p className="field-error">{catalog.error.message}</p>
        : <PermissionList permissions={catalog.result ?? []} selected={selected} me={me} isSystem={isSystem}
          onChange={(permission, checked) => { setSelected((old) => checked ? [...old, permission] : old.filter((item) => item !== permission)); setErrors((old) => ({ ...old, permissions: "" })); }} />}
      {errors.permissions && <p className="field-error">{errors.permissions}</p>}
    </fieldset>
    {unavailablePermissions && <div className="notice error" role="alert">
      <span>Một số thay đổi quyền không còn được phép. Xác nhận bỏ các thay đổi đó trước khi lưu.</span>
      <button type="button" disabled={busy || (readPermissions && catalog.loading)} onClick={() =>
        setSelected((current) => [...original.filter((code) => !editable.has(code)), ...current.filter((code) => editable.has(code))])}>
        Bỏ thay đổi quyền không khả dụng
      </button>
    </div>}
    {summary && <p className="notice error" role="alert">{summary}</p>}
  </Dialog>;
}

function RoleTable({ list, me, busy, onEdit, onDelete }) {
  return <div className="table-wrap" tabIndex="0" role="region" aria-label="Bảng vai trò">
    <table className="roles-table">
      <thead><tr><th scope="col">Mã</th><th scope="col">Tên vai trò</th><th scope="col">Quyền</th><th scope="col">Người dùng</th>
        <th scope="col">Loại</th><th scope="col">Thao tác</th></tr></thead>
      <tbody>{list.loading || !list.rows.length ? <TableState list={list} columns={6} empty="Không tìm thấy vai trò." />
        : list.rows.map((role) => {
          const edit = can(me, "roles:update");
          const remove = can(me, "roles:delete") && !role.isSystem;
          return <tr key={role.id}>
            <td><span className="role-code mono">{role.code}</span></td>
            <th scope="row">{role.name}{role.description && <small className="role-description">{role.description}</small>}</th>
            <td>{role.permissions.length ? <div className="chips">{role.permissions.map((code) => <span key={code} className="badge permission mono">{code}</span>)}</div>
              : <span className="muted">Không có quyền</span>}</td>
            <td className="number">{role.userCount}</td><td><span className={`badge ${role.isSystem ? "system" : "custom"}`}>{role.isSystem ? "Hệ thống" : "Tùy chỉnh"}</span></td>
            <td><div className="row-actions">
              {edit && <button type="button" disabled={busy} onClick={() => onEdit(role)}>Sửa</button>}
              {remove && <button type="button" className="danger" disabled={busy} onClick={() => onDelete(role)}>Xóa</button>}
              {!edit && !remove && <span className="muted">—</span>}
            </div></td>
          </tr>;
        })}</tbody>
    </table>
  </div>;
}

function RolesPage({ me, notify, reloadMe }) {
  const [q, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [modal, setModal] = useState(null);
  const [busy, setBusy] = useState(false);
  const list = usePagedList("/roles", { page, limit, sort: "name", ...(q ? { q } : {}) }, setPage, notify);
  const catalog = useRemote(loadPermissions, notify, can(me, "permissions:read"));
  const activeModal = modal && (modal.role ? can(me, "roles:update") : can(me, "roles:create")) ? modal : null;
  useEffect(() => { if (modal && !activeModal) setModal(null); }, [modal, activeModal]);
  const changeSearch = useCallback((text) => { setQuery(text.length >= 2 ? text : ""); setPage(1); }, []);

  async function remove(role) {
    if (busy || role.isSystem || !window.confirm(`Bạn có chắc muốn xóa vai trò "${role.name}"?`)) return;
    setBusy(true);
    try {
      await api.delete(`/roles/${role.id}`);
      notify("success", "Đã xóa vai trò.");
      list.refresh();
    } catch (error) {
      reportError(notify, error);
      if (error.status === 404) list.refresh();
    } finally {
      setBusy(false);
    }
  }

  return <>
    <PageHeading kicker="Quản trị truy cập" title="Vai trò" description="Xem các bộ quyền, tạo vai trò và thay đổi quyền truy cập."
      action={can(me, "roles:create") && <button type="button" className="primary" onClick={() => setModal({})}><Icon name="plus" size={18} />Thêm vai trò</button>} />
    <section className="panel" aria-label="Danh sách vai trò">
      <div className="toolbar"><SearchBar onSearch={changeSearch} placeholder="Tìm theo mã hoặc tên vai trò" />
        {catalog.error && <button type="button" onClick={catalog.refresh}>Tải lại danh mục quyền</button>}
      </div>
      <RoleTable list={list} me={me} busy={busy} onEdit={(role) => setModal({ role })} onDelete={remove} />
      <Pagination meta={list.meta} limit={limit} onPage={setPage} loading={list.loading} onLimit={(value) => { setLimit(value); setPage(1); }} />
    </section>
    {activeModal && <RoleModal role={activeModal.role} catalog={catalog} me={me} notify={notify} onClose={() => setModal(null)}
      onChanged={() => { setModal(null); list.refresh(); }} refreshList={list.refresh} reloadMe={reloadMe} />}
  </>;
}

function MyProfile({ me }) {
  return <>
    <PageHeading kicker="Tài khoản" title="Hồ sơ của tôi" description="Thông tin tài khoản của bạn, vai trò và các quyền đang có hiệu lực." />
    <div className="profile-grid">
      <section className="panel profile-panel"><h2>Thông tin cá nhân</h2>
        <dl className="profile-details">
          <div><dt>Họ tên</dt><dd>{me.fullName}</dd></div>
          <div><dt>Email</dt><dd>{me.email}</dd></div>
          <div><dt>Số điện thoại</dt><dd>{me.phone || "Chưa cập nhật"}</dd></div>
          <div><dt>Trạng thái</dt><dd><StatusBadge status={me.status} /></dd></div>
        </dl>
      </section>
      <section className="panel profile-panel">
        <h2>Vai trò</h2><RoleBadges roles={me.roles} />
        <h2 className="profile-permissions">Quyền hiệu lực</h2>
        {me.permissions.length ? <ul className="chips plain-list">{me.permissions.map((code) => <li key={code} className="badge permission mono">{code}</li>)}</ul>
          : <p className="muted">Tài khoản không có quyền quản trị nào.</p>}
      </section>
    </div>
  </>;
}

function CreateOnlyActions({ me, notify, reloadMe }) {
  const [action, setAction] = useState(null);
  const createUser = can(me, "users:create") && !can(me, "users:read");
  const createRole = can(me, "roles:create") && !can(me, "roles:read");
  const openUser = action === "user" && createUser;
  const openRole = action === "role" && createRole;
  const roleCatalog = useRemote(loadRoleCatalog, notify, openUser && can(me, "roles:assign") && can(me, "roles:read"));
  const permissionCatalog = useRemote(loadPermissions, notify, openRole && can(me, "permissions:read"));
  useEffect(() => {
    if ((action === "user" && !createUser) || (action === "role" && !createRole)) setAction(null);
  }, [action, createUser, createRole]);
  if (!createUser && !createRole) return null;
  const close = () => setAction(null);
  // No list is mounted for the corresponding resource without its read permission.
  const noList = () => {};
  return <section className="panel" aria-label="Thao tác tạo mới">
    <div className="row-actions">
      {createUser && <button type="button" className="primary" onClick={() => setAction("user")}>Thêm người dùng</button>}
      {createRole && <button type="button" className="primary" onClick={() => setAction("role")}>Thêm vai trò</button>}
    </div>
    {openUser && <UserModal me={me} catalog={roleCatalog} notify={notify} onClose={close} onChanged={close}
      refreshLists={noList} reloadMe={reloadMe} />}
    {openRole && <RoleModal me={me} catalog={permissionCatalog} notify={notify} onClose={close} onChanged={close}
      refreshList={noList} reloadMe={reloadMe} />}
  </section>;
}

function App() {
  const [me, setMe] = useState(null);
  const [tab, setTab] = useState(null);
  const [checking, setChecking] = useState(() => Boolean(getToken()));
  const [restoreError, setRestoreError] = useState(null);
  const [toast, setToast] = useState(null);
  const timer = useRef(null);
  const inFlight = useRef(null);
  const meRequest = useRef(0);
  const dismiss = useCallback(() => { clearTimeout(timer.current); setToast(null); }, []);
  const notify = useCallback((type, text) => {
    clearTimeout(timer.current);
    setToast({ type, text });
    timer.current = setTimeout(() => setToast(null), 4000);
  }, []);
  const logout = useCallback(() => {
    setToken(null);
    setMe(null);
    setTab(null);
    setRestoreError(null);
    setChecking(false);
    dismiss();
  }, [dismiss]);

  const loadMe = useCallback(async () => {
    const revision = getAuthRevision();
    const request = ++meRequest.current;
    const { data } = await api.get("/me");
    if (meRequest.current === request && getAuthRevision() === revision && getToken()) setMe(data);
  }, []);
  const reloadMe = useCallback(async ({ fresh = false } = {}) => {
    if (!getToken()) return;
    const revision = getAuthRevision();
    if (!fresh && inFlight.current?.revision === revision) return inFlight.current.done;
    const flight = { revision, done: null };
    inFlight.current = flight;
    flight.done = (async () => {
      try {
        await loadMe();
      } catch (error) {
        if (inFlight.current === flight && getAuthRevision() === revision && error.status !== 401) {
          reportError(notify, error);
        }
      } finally {
        if (inFlight.current === flight) inFlight.current = null;
      }
    })();
    return flight.done;
  }, [loadMe, notify]);

  useEffect(() => {
    const expire = () => {
      setMe(null);
      setTab(null);
      setRestoreError(null);
      setChecking(false);
      notify("error", "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
    };
    const refreshProfile = () => { if (getToken()) void reloadMe(); };
    window.addEventListener("rbac:expired", expire);
    window.addEventListener("rbac:forbidden", refreshProfile);
    window.addEventListener("focus", refreshProfile);
    return () => {
      window.removeEventListener("rbac:expired", expire);
      window.removeEventListener("rbac:forbidden", refreshProfile);
      window.removeEventListener("focus", refreshProfile);
      clearTimeout(timer.current);
    };
  }, [notify, reloadMe]);

  const restoreSession = useCallback(async () => {
    if (!getToken()) return;
    const revision = getAuthRevision();
    setChecking(true);
    setRestoreError(null);
    try {
      await loadMe();
    } catch (error) {
      if (getAuthRevision() !== revision) return;
      if (error.status === 401) {
        setToken(null);
        reportError(notify, error);
      } else {
        setRestoreError(error.message || "Không thể tải hồ sơ. Vui lòng thử lại.");
      }
    } finally {
      setChecking(false);
    }
  }, [loadMe, notify]);

  useEffect(() => { void restoreSession(); }, [restoreSession]);

  async function login(email, password) {
    const { data } = await api.post("/auth/tokens", { grantType: "password", email, password });
    dismiss();
    setToken(data.accessToken);
    await restoreSession();
  }

  const tabs = me ? [
    ...(can(me, "users:read") ? [{ key: "users", name: "Người dùng", icon: "users" }] : []),
    ...(can(me, "roles:read") ? [{ key: "roles", name: "Vai trò", icon: "shield" }] : []),
    { key: "profile", name: "Hồ sơ của tôi", icon: "person" },
  ] : [];
  const current = tabs.find((item) => item.key === tab)?.key ?? tabs[0]?.key;

  return <>
    {checking ? <main className="boot" role="status">Đang kiểm tra phiên đăng nhập…</main>
      : !me && restoreError ? <main className="login-page"><section className="login-panel">
        <div className="login-content">
          <h1>Chưa tải được hồ sơ</h1>
          <p className="notice error" role="alert">{restoreError}</p>
          <div className="row-actions">
            <button type="button" className="primary" onClick={restoreSession}>Thử lại</button>
            <button type="button" onClick={logout}>Đăng xuất</button>
          </div>
        </div>
      </section></main>
      : !me ? <LoginPage onLogin={login} />
      : <>
        <header className="app-header">
          <div className="container header-main">
            <Brand />
            <div className="session"><div className="session-identity"><strong>{me.fullName}</strong><span>{me.email}</span></div>
              <button type="button" className="logout" onClick={logout}><Icon name="logout" size={17} />Đăng xuất</button>
            </div>
          </div>
          <div className="container header-bottom">
            <nav className="tabs" aria-label="Mục quản lý">{tabs.map((item) => <button type="button" key={item.key}
              aria-current={item.key === current ? "page" : undefined} onClick={() => setTab(item.key)}>
              <Icon name={item.icon} size={18} />{item.name}
            </button>)}</nav>
            {me.roles.length > 0 && <div className="session-roles" aria-label="Vai trò của bạn"><RoleBadges roles={me.roles} /></div>}
          </div>
        </header>
        <main className="container workspace">
          <CreateOnlyActions me={me} notify={notify} reloadMe={reloadMe} />
          {current === "users" && <UsersPage me={me} notify={notify} reloadMe={reloadMe} />}
          {current === "roles" && <RolesPage me={me} notify={notify} reloadMe={reloadMe} />}
          {current === "profile" && <MyProfile me={me} />}
        </main>
      </>}
    <Toast toast={toast} onClose={dismiss} />
  </>;
}

ReactDOM.createRoot(document.getElementById("root")).render(<App />);
