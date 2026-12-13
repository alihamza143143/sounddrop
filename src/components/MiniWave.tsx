/** Small static waveform for list rows (SVG, no JS needed). */
export function MiniWave({ peaks }: { peaks: number[] }) {
  const n = peaks.length || 1;
  const loudest = Math.max(0.05, ...peaks);
  return (
    <svg className="miniwave" viewBox={`0 0 ${n * 3} 24`} preserveAspectRatio="none" aria-hidden="true">
      {peaks.map((p, i) => {
        const h = Math.max(1.5, (p / loudest) * 22);
        return <rect key={i} x={i * 3} y={12 - h / 2} width={2} height={h} rx={1} />;
      })}
    </svg>
  );
}
