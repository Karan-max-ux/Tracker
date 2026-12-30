import { Badge } from "@/components/ui/badge";

interface PageHeaderProps {
  title: string;
  description?: string;
  dateBadge?: string;
  actions?: React.ReactNode;
}

export function PageHeader({
  title,
  description,
  dateBadge,
  actions,
}: PageHeaderProps) {
  return (
    <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="font-headline text-headline-lg text-on-surface">
            {title}
          </h2>
          {dateBadge && <Badge variant="subtle">{dateBadge}</Badge>}
        </div>
        {description && (
          <p className="text-body-md text-text-secondary">{description}</p>
        )}
      </div>
      {actions && <div className="flex items-center gap-2.5">{actions}</div>}
    </section>
  );
}
