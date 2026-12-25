export const MARK_PATH =
  "M31.04 8.27L20.72 11.32L23.77 1L18.76 0.96L15.99 12.2L13.28 0.99L8.27 0.96L11.32 11.29L1 8.23L0.96 13.24L12.19 16.02L0.99 18.72L0.96 23.73L11.29 20.68L8.23 31L13.24 31.04L15.99 19.8L18.72 31.01L23.73 31.04L20.68 20.72L31 23.77L31.04 18.76L19.8 15.99L31.01 13.28Z";

/** The ATTESTORY mark: the star of the logo tile, traced from the original file, in the colour of the text around it. */
export function Mark({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={className} aria-hidden="true">
      <path className="seal" fill="currentColor" d={MARK_PATH} />
    </svg>
  );
}
