import { useMonthPager } from '../hooks/useMonthPager';

/** Page view that follows the finger, with adjacent ranges visible while swiping. */
export default function MonthPager({
  pageKey,
  renderMonth,
  onPrev,
  onNext,
  mobileOnly = false,
}) {
  const { viewportRef, trackRef, paging } = useMonthPager({
    onPrev,
    onNext,
    mobileOnly,
  });

  return (
    <div ref={viewportRef} className="touch-pan-y overflow-hidden">
      <div
        ref={trackRef}
        className={paging ? 'relative will-change-transform' : 'relative'}
      >
        {paging && (
          <div
            aria-hidden="true"
            inert
            className="absolute top-0 right-full w-full"
          >
            {renderMonth(-1)}
          </div>
        )}
        <div key={pageKey} className="motion-reduce:animate-fade-in">
          {renderMonth(0)}
        </div>
        {paging && (
          <div
            aria-hidden="true"
            inert
            className="absolute top-0 left-full w-full"
          >
            {renderMonth(1)}
          </div>
        )}
      </div>
    </div>
  );
}
