/**
 * The product, shown on the device it runs on.
 *
 * A screenshot of a near-black app on a near-black page reads as a hole, and a
 * bordered box around it reads as a document. A laptop or a phone around the
 * same pixels reads as a product, which is what a landing page is for. Drawn in
 * CSS, so there is no mockup image to keep in step with the screenshot.
 */

export function LaptopFrame({
  src,
  alt,
  eager = false,
  className = '',
}: {
  src: string;
  alt: string;
  eager?: boolean;
  className?: string;
}) {
  return (
    <div className={`w-full ${className}`}>
      <div className="rounded-t-[14px] border border-white/10 bg-[#0b0c0e] p-[1.2%] pb-[1.6%] shadow-[0_30px_80px_-20px_rgba(0,0,0,0.8)]">
        <div className="mx-auto mb-[0.9%] h-1.5 w-1.5 rounded-full bg-white/15" />
        <div className="overflow-hidden rounded-[4px] bg-black" style={{ aspectRatio: '16 / 9' }}>
          <img src={src} alt={alt} loading={eager ? 'eager' : 'lazy'} className="h-full w-full object-cover object-top" />
        </div>
      </div>
      <div className="relative mx-[-4%] h-3 rounded-b-[10px] border border-t-0 border-white/10 bg-gradient-to-b from-[#2a2d33] to-[#16181b] sm:h-4">
        <div className="absolute left-1/2 top-0 h-1.5 w-[14%] -translate-x-1/2 rounded-b-md bg-black/50" />
      </div>
    </div>
  );
}

export function PhoneFrame({
  src,
  alt,
  eager = false,
  className = '',
}: {
  src: string;
  alt: string;
  eager?: boolean;
  className?: string;
}) {
  return (
    <div
      className={`rounded-[2.2rem] border border-white/15 bg-[#0b0c0e] p-[3.5%] shadow-[0_30px_80px_-15px_rgba(0,0,0,0.85)] ${className}`}
    >
      <div className="relative overflow-hidden rounded-[1.75rem] bg-black" style={{ aspectRatio: '9 / 19.5' }}>
        <div className="absolute left-1/2 top-[1.6%] z-10 h-[2.6%] w-[30%] -translate-x-1/2 rounded-full bg-black" />
        <img src={src} alt={alt} loading={eager ? 'eager' : 'lazy'} className="h-full w-full object-cover object-top" />
      </div>
    </div>
  );
}

/** A browser window, for screens that are pages rather than the whole console. */
export function BrowserFrame({ src, alt, aspect = '4 / 3' }: { src: string; alt: string; aspect?: string }) {
  return (
    <div className="overflow-hidden rounded-xl border border-white/10 bg-[#0b0c0e] shadow-[0_24px_60px_-20px_rgba(0,0,0,0.8)]">
      <div className="flex items-center gap-1.5 border-b border-white/[0.06] px-3 py-2.5">
        <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
        <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
        <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
      </div>
      <div style={{ aspectRatio: aspect }}>
        <img src={src} alt={alt} loading="lazy" className="h-full w-full object-cover object-top" />
      </div>
    </div>
  );
}
