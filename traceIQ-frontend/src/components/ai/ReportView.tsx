import { ArrowRight, Sparkles } from 'lucide-react';

export interface Report {
  summary: string;
  findings: string[];
  recommendations: string[];
}

// An AI investigation report. Used in the AI panel right after it's written, and on the
// Investigations page when you reopen an old one, so both read the same way.
export function ReportView({ report, showHeading = true }: { report: Report; showHeading?: boolean }) {
  return (
    <div>
      {showHeading && (
        <p className="mb-2 flex items-center gap-2 text-[12.5px] font-medium text-accent">
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" /> Investigation report
        </p>
      )}
      <p className="text-[14.5px] leading-relaxed text-primary">{report.summary}</p>

      {report.findings?.length > 0 && (
        <>
          <p className="mt-5 text-[13px] font-medium text-muted">What it found</p>
          <ol className="mt-2 flex flex-col gap-2">
            {report.findings.map((f, i) => (
              <li key={i} className="flex gap-3 text-[13.5px] leading-relaxed text-secondary">
                <span className="font-mono text-[12px] leading-[22px] text-muted">{i + 1}</span>
                <span>{f}</span>
              </li>
            ))}
          </ol>
        </>
      )}

      {report.recommendations?.length > 0 && (
        <>
          <p className="mt-5 text-[13px] font-medium text-muted">What to do</p>
          <ul className="mt-2 flex flex-col gap-2">
            {report.recommendations.map((r, i) => (
              <li key={i} className="flex gap-3 text-[13.5px] leading-relaxed text-secondary">
                <ArrowRight className="mt-1 h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
                <span>{r}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
