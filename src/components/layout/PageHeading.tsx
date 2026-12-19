import type { ReactNode } from 'react';

export function PageHeading({ title, description, children }: {
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <header className="v2-page-heading">
      <h1>{title}</h1>
      {description && <p>{description}</p>}
      {children}
    </header>
  );
}
