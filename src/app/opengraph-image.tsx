import { ImageResponse } from 'next/og';
import { join } from 'node:path';
import { readFile } from 'node:fs/promises';

export const alt = 'CDN DayZ community servers';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default async function OpenGraphImage() {
  const logo = await readFile(join(process.cwd(), 'src/assets/og-logo.jpg'), 'base64');

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          gap: 64,
          padding: '0 96px',
          background: 'linear-gradient(135deg, #0b0d0c 0%, #161a18 60%, #2a1212 100%)',
          color: '#f5f5f3',
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`data:image/jpeg;base64,${logo}`} width={300} height={300} alt="" style={{ borderRadius: 24 }} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div style={{ fontSize: 88, fontWeight: 800, letterSpacing: -2 }}>CDN DayZ</div>
          <div style={{ fontSize: 36, color: '#c9ccc9', lineHeight: 1.3 }}>
            Community servers, live player counts, wipe schedules and map guides.
          </div>
          <div style={{ fontSize: 28, color: '#e05252' }}>cdndayz.com</div>
        </div>
      </div>
    ),
    size,
  );
}
