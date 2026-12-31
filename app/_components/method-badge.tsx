import { cn } from "cn";
import { METHOD_ORDER, METHODS } from "@/lib/city/methods";
import type { Method } from "@/lib/city/methods";

/** The badge saying how the viewer came by a statement (lib/city/methods.ts);
 *  its colours are ui.css's, by `data-method`. */
export const MethodBadge = ({
  method,
  className,
}: {
  method: Method;
  className?: string;
}) => {
  const info = METHODS[method];
  return (
    <span
      className={cn(
        "method-badge inline-flex shrink-0 items-center gap-0.5 rounded-full border px-1.5 py-px text-[9px] leading-tight font-semibold tracking-[0.02em] whitespace-nowrap",
        className
      )}
      data-method={method}
      title={`${info.label}: ${info.meaning}`}
    >
      <span aria-hidden className="text-[9.5px] font-bold">
        {info.glyph}
      </span>
      {info.label}
    </span>
  );
};

/** The glyph alone, after a fact the viewer inferred (detected or assumed). */
export const MethodMark = ({ method }: { method: Method }) => {
  const info = METHODS[method];
  return (
    <span
      className="ml-1.5 text-[11px] font-bold"
      data-method={method}
      title={`${info.label}: ${info.meaning}`}
    >
      <span aria-hidden>{info.glyph}</span>
      <span className="sr-only">({info.label})</span>
    </span>
  );
};

/** The four badges and what they mean, deterministic first. */
export const MethodLegend = () => (
  <dl className="space-y-1.5 text-[10.5px] leading-snug text-muted-foreground">
    {METHOD_ORDER.map((method) => (
      <div className="flex items-start gap-2" key={method}>
        <dt className="w-[5.5rem] shrink-0">
          <MethodBadge method={method} />
        </dt>
        <dd>{METHODS[method].meaning}</dd>
      </div>
    ))}
  </dl>
);
