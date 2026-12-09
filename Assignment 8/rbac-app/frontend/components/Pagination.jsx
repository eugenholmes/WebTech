function Pagination({ meta, limit, onPageChange, onLimitChange }) {
  const { page, totalItems, totalPages } = meta;
  return (
    <div className="pagination">
      <label>
        Hiển thị: <select value={limit} onChange={(e) => onLimitChange(Number(e.target.value))}>
          {[5, 10, 20].map((size) => <option key={size} value={size}>{size}</option>)}
        </select> dòng/trang · Tổng {totalItems}
      </label>
      <div className="pagination-buttons">
        <button disabled={page <= 1} onClick={() => onPageChange(page - 1)}>Trước</button>
        <span>Trang {page}/{totalPages}</span>
        <button disabled={page >= totalPages} onClick={() => onPageChange(page + 1)}>Sau</button>
      </div>
    </div>
  );
}
