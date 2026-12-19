import { verifyAdminSession } from '@/lib/session';
import { NextRequest, NextResponse } from 'next/server';
import { promises as fs } from 'fs';
import { join } from 'path';

const NEWS_FILE = join(process.cwd(), 'src/data/news-feed.json');
const NEWS_KEY = 'cdn:news-feed';

type NewsItem = {
    id: string | number;
    type: 'alert' | 'event' | 'info' | 'update';
    message: string;
    date?: string;
    publishedAt?: string;
};


async function readNews() {
    // Use Vercel KV in production
    if (process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN) {
        // Let a failed read throw. Serving the bundled file instead would show
        // old data, and the editor could then save it over the real data.
        const { kv } = await import('@vercel/kv');
        return (await kv.get(NEWS_KEY)) || [];
    }

    // Fallback to local file system (development)
    try {
        const content = await fs.readFile(NEWS_FILE, 'utf-8');
        return JSON.parse(content);
    } catch (error) {
        console.error('Error reading news file:', error);
        return [];
    }
}

async function writeNews(data: NewsItem[]) {
    // Use Vercel KV in production
    if (process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN) {
        try {
            const { kv } = await import('@vercel/kv');
            await kv.set(NEWS_KEY, data);
            return true;
        } catch (error) {
            console.error('Error writing to Vercel KV:', error);
            return false;
        }
    }

    // Fallback to local file system (development)
    try {
        await fs.writeFile(NEWS_FILE, JSON.stringify(data, null, 2));
        return true;
    } catch (error) {
        console.error('Error writing news file:', error);
        return false;
    }
}

function normalizeNewsItems(items: unknown[]): NewsItem[] {
    return items
        .filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
        .map((item) => {
            const normalizedItem: NewsItem = {
                id: typeof item.id === 'string' || typeof item.id === 'number' ? item.id : Date.now(),
                type: item.type === 'alert' || item.type === 'event' || item.type === 'info' || item.type === 'update' ? item.type : 'info',
                message: typeof item.message === 'string' ? item.message.trim() : '',
            };

            if (typeof item.date === 'string' && item.date.trim()) {
                normalizedItem.date = item.date.trim();
            }

            if (typeof item.publishedAt === 'string' && !Number.isNaN(new Date(item.publishedAt).getTime())) {
                normalizedItem.publishedAt = item.publishedAt;
            }

            return normalizedItem;
        })
        .filter((item) => item.message.length > 0);
}

export async function GET(request: Request) {
    try {
        // Vercel's CDN ignores no-store on the request, so the admin editor adds
        // ?fresh=... to skip the cached copy. Visitors see a save within two minutes.
        const fresh = new URL(request.url).searchParams.has('fresh');
        const news = await readNews();
        return NextResponse.json(news, {
            headers: { 'Cache-Control': fresh ? 'private, no-store' : 'public, s-maxage=60, stale-while-revalidate=60' },
        });
    } catch (error) {
        console.error('Error fetching news ticker:', error);
        return NextResponse.json(
            { error: 'Failed to fetch news ticker' },
            { status: 500, headers: { 'Cache-Control': 'no-store' } }
        );
    }
}

export async function PUT(request: NextRequest) {
    try {
        // Verify admin session
        if (!await verifyAdminSession(request)) {
            return NextResponse.json(
                { error: 'Unauthorized' },
                { status: 401 }
            );
        }

        const newsData = await request.json().catch(() => null);

        // Validate news data is an array
        if (!Array.isArray(newsData)) {
            return NextResponse.json(
                { error: 'News data must be an array' },
                { status: 400 }
            );
        }

        if (newsData.length > 50 || newsData.some(item =>
            !item || typeof item !== 'object' || Array.isArray(item) ||
            typeof item.message !== 'string' || item.message.length > 500 ||
            [item.id, item.type, item.date, item.publishedAt].some(value => typeof value === 'string' && value.length > 128)
        )) {
            return NextResponse.json({ error: 'Invalid or oversized news items' }, { status: 400 });
        }

        const normalizedNews = normalizeNewsItems(newsData);

        const success = await writeNews(normalizedNews);

        if (!success) {
            return NextResponse.json(
                { error: 'Failed to save news' },
                { status: 500 }
            );
        }

        return NextResponse.json({ success: true, message: 'News updated successfully' });
    } catch (error) {
        console.error('Error updating news ticker:', error);
        return NextResponse.json(
            { error: 'Failed to update news ticker' },
            { status: 500 }
        );
    }
}
