export function BrandMark({ size = 'md', onLight = false }) {
  const heightClass = size === 'sm' ? 'h-6' : size === 'lg' ? 'h-10' : 'h-8';

  if (onLight) {
    return (
      <span className="inline-flex shrink-0 items-center bg-obsidian px-2.5 py-1.5">
        <img
          src="/logo-mini.png"
          alt="Mister Barber"
          className={`w-auto object-contain ${heightClass}`}
        />
      </span>
    );
  }

  return (
    <img
      src="/logo-mini.png"
      alt="Mister Barber"
      className={`w-auto shrink-0 object-contain ${heightClass}`}
    />
  );
}
