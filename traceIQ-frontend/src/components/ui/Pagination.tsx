import { ChevronLeft, ChevronRight } from 'lucide-react';
import { button, buttonSmall } from './styles';
import { cn } from '@/lib/utils';

// Previous / Next for the cursor-paginated lists (audit log, alerts, investigations).
export function Pagination({ hasPrev, hasNext, onPrev, onNext }: {
  hasPrev: boolean;
  hasNext: boolean;
  onPrev: () => void;
  onNext: () => void;
}) {
  if (!hasPrev && !hasNext) return null; // everything fits on one page
  return (
    <nav className="flex items-center justify-end gap-2 pt-4" aria-label="Pages">
      <button type="button" onClick={onPrev} disabled={!hasPrev} className={cn(button.secondary, buttonSmall)}>
        <ChevronLeft className="h-4 w-4" aria-hidden="true" /> Previous
      </button>
      <button type="button" onClick={onNext} disabled={!hasNext} className={cn(button.secondary, buttonSmall)}>
        Next <ChevronRight className="h-4 w-4" aria-hidden="true" />
      </button>
    </nav>
  );
}
