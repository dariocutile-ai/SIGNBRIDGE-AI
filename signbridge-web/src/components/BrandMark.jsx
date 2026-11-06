// Marca SignBridge: un puente en arco cuyo tablero une dos manos (señante e intérprete).
const BrandMark = ({ className = 'h-5 w-5' }) => (
  <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true" focusable="false">
    <path d="M3.5 22.5C8 8.5 24 8.5 28.5 22.5" />
    <path d="M2 24.5h28" />
    <path d="M10 17.4v7M16 14.6v9.9M22 17.4v7" strokeWidth="2" />
  </svg>
);

export default BrandMark;
