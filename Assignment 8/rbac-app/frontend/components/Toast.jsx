function Toast({ toast }) {
  return toast && <div className={`toast ${toast.type}`}>{toast.text}</div>;
}
