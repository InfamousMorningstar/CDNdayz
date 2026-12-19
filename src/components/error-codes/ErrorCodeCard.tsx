import type { DayzErrorCode } from '@/data/dayzErrorCodes';
import type { DayzErrorReference } from '@/data/dayzErrorReferences';
import { StatusBadge } from '@/components/error-codes/StatusBadge';

type ErrorCodeCardProps = {
  item: DayzErrorCode;
  references: DayzErrorReference[];
};

function DetailList({ title, items }: { title: string; items: string[] }) {
  return (
    <div className="error-detail-list">
      <h4>{title}</h4>
      <ul>
        {items.map((entry) => <li key={entry}>{entry}</li>)}
      </ul>
    </div>
  );
}

export function ErrorCodeCard({ item, references }: ErrorCodeCardProps) {
  return (
    <article className="error-entry">
      <header>
        <div>
          <code>{item.code}</code>
          <h3>{item.title}</h3>
        </div>
        <StatusBadge status={item.status} />
      </header>

      <p>{item.description}</p>

      <div className="error-details-grid">
        <DetailList title="Common causes" items={item.commonCauses} />
        <DetailList title="Recommended fixes" items={item.recommendedFixes} />
      </div>

      {references.length > 0 && (
        <footer className="error-entry-sources">
          <span>Sources</span>
          {references.map((reference) => (
            <a key={reference.id} href={reference.url} target="_blank" rel="noreferrer" aria-label={reference.title}>
              {reference.id}
            </a>
          ))}
        </footer>
      )}
    </article>
  );
}
