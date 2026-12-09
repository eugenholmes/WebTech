(() => {
  const configuredBase = document.querySelector('meta[name="rbac-api-base"]')?.content.trim();
  const baseURL = configuredBase || "/api/v1";
  const TOKEN_KEY = "rbac_token";
  let token = null;
  let authRevision = 0;
  let storageAvailable = true;
  try { token = sessionStorage.getItem(TOKEN_KEY); } catch { storageAvailable = false; }

  function setToken(value) {
    token = value;
    authRevision += 1;
    try {
      if (value) sessionStorage.setItem(TOKEN_KEY, value);
      else sessionStorage.removeItem(TOKEN_KEY);
    } catch { storageAvailable = false; /* Keep the session in this page only. */ }
  }

  function normalizeError(error) {
    if (axios.isCancel(error)) return { status: 0, code: "CANCELED", details: [] };
    if (!error.response) {
      const timeout = ["ECONNABORTED", "ETIMEDOUT"].includes(error.code);
      return {
        status: 0,
        code: timeout ? "TIMEOUT" : "NETWORK_ERROR",
        message: timeout ? "Không kết nối được máy chủ: máy chủ phản hồi quá lâu."
          : "Không kết nối được máy chủ. Hãy kiểm tra máy chủ, mạng hoặc cấu hình CORS.",
        details: [],
      };
    }
    const { status, data } = error.response;
    const payload = data?.error;
    return {
      status,
      code: payload?.code || `HTTP_${status}`,
      message: payload?.message || `Máy chủ trả về lỗi ${status}.`,
      details: Array.isArray(payload?.details) ? payload.details : [],
    };
  }

  const api = axios.create({ baseURL, timeout: 10000 });
  api.interceptors.request.use((config) => {
    if (token && storageAvailable) {
      let changed = false;
      try { changed = sessionStorage.getItem(TOKEN_KEY) !== token; }
      catch { storageAvailable = false; }
      if (changed) {
        setToken(null);
        window.dispatchEvent(new Event("rbac:expired"));
      }
    }
    if (config.expectedAuthRevision !== undefined && (!token || config.expectedAuthRevision !== authRevision)) {
      throw new axios.CanceledError("Phiên đăng nhập đã thay đổi. Thao tác đã dừng.");
    }
    config.authRevision = authRevision;
    if (token && config.url !== "/auth/tokens") config.headers.set("Authorization", `Bearer ${token}`);
    return config;
  });

  api.interceptors.response.use((response) => response, (error) => {
    const err = normalizeError(error);
    const config = error.config;
    if (config && config.url !== "/auth/tokens" && config.authRevision === authRevision && token) {
      if (err.status === 401) {
        setToken(null);
        window.dispatchEvent(new Event("rbac:expired"));
      } else if (err.status === 403 && config.url !== "/me") {
        window.dispatchEvent(new Event("rbac:forbidden"));
      }
    }
    return Promise.reject(err);
  });

  window.RbacApi = Object.freeze({ api, setToken, getToken: () => token, getAuthRevision: () => authRevision });
})();
