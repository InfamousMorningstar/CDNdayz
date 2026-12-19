import Link from 'next/link';
import { ArrowRight, Compass } from 'lucide-react';

export default function NotFound() {
  return (
    <div className="v2-shell lost-design" data-page-design="not-found">
      <div className="lost-scene" aria-hidden="true">
        <span>404</span>
        <Compass size={62} strokeWidth={1.25} />
      </div>
      <div>
        <h1>Page not found.</h1>
        <p>The link may be out of date. Start again from the homepage or go straight to the server directory.</p>
        <div className="lost-actions">
          <Link href="/" className="v2-button v2-button-primary">Back home <ArrowRight size={16} aria-hidden="true" /></Link>
          <Link href="/servers" className="v2-button v2-button-secondary">Find a server</Link>
        </div>
      </div>
    </div>
  );
}
