import { useState } from 'react';
import { STAR_LABELS } from '../../services/afterSalesService';

const STAR_PATH =
  'M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z';

/**
 * Hiển thị (read-only) hoặc chọn số sao (interactive) từ 1 đến 5.
 */
export default function StarRating({
  value = 0,
  interactive = false,
  onChange,
  size = 18,
  showLabel = false,
  className = '',
}) {
  const [hovered, setHovered] = useState(0);
  const displayValue = interactive && hovered > 0 ? hovered : Number(value) || 0;

  return (
    <div className={`inline-flex items-center gap-1 ${className}`}>
      <div
        className="inline-flex items-center gap-0.5"
        role={interactive ? 'radiogroup' : 'img'}
        aria-label={`Đánh giá ${Number(value || 0).toFixed(1)} trên 5 sao`}
        onMouseLeave={() => interactive && setHovered(0)}
      >
        {[1, 2, 3, 4, 5].map((star) => {
          const filled = displayValue >= star - 0.25;
          if (interactive) {
            return (
              <button
                key={star}
                type="button"
                role="radio"
                aria-checked={Number(value) === star}
                aria-label={`${star} sao - ${STAR_LABELS[star]}`}
                onMouseEnter={() => setHovered(star)}
                onClick={() => onChange?.(star)}
                className="p-0.5 cursor-pointer transition-transform hover:scale-110 focus:outline-none"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 24 24"
                  width={size}
                  height={size}
                  fill={filled ? '#F59E0B' : '#E5E7EB'}
                >
                  <path d={STAR_PATH} />
                </svg>
              </button>
            );
          }

          return (
            <svg
              key={star}
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              width={size}
              height={size}
              fill={filled ? '#F59E0B' : '#E5E7EB'}
            >
              <path d={STAR_PATH} />
            </svg>
          );
        })}
      </div>

      {showLabel && displayValue > 0 && (
        <span className="ml-1.5 text-sm font-semibold text-orange-500">
          {STAR_LABELS[Math.round(displayValue)] || ''}
        </span>
      )}
    </div>
  );
}
