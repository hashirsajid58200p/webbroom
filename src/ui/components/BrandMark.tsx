export function BrandMark({ size = 20 }: { size?: number }) {
  return (
    <img
      src="/icons/icon-128.png"
      width={size}
      height={size}
      alt=""
      aria-hidden="true"
      style={{ display: 'block', flexShrink: 0 }}
    />
  );
}
