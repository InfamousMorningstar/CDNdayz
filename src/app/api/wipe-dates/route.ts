import { verifyAdminSession } from '@/lib/session';
import { NextRequest, NextResponse } from 'next/server';
import { promises as fs } from 'fs';
import { join } from 'path';

const WIPE_DATES_FILE = join(process.cwd(), 'src/data/wipe-dates.json');
const WIPE_DATES_KEY = 'cdn:wipe-dates';

export type WipeDates = {
    nextWipeWindow: string;
    windowEndsOn?: string;
    wipeCycleMonths: number;
    estimatedDaysUntilWipe: number;
    lastWipeDate: string;
    notes: string;
};


async function readWipeDates() {
    // Use Vercel KV in production
    if (process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN) {
        // Let a failed read throw. Serving the bundled file instead would show
        // old data, and the editor could then save it over the real data.
        const { kv } = await import('@vercel/kv');
        return (await kv.get(WIPE_DATES_KEY)) || getDefaultWipeDates();
    }

    // Fallback to local file system (development)
    try {
        const content = await fs.readFile(WIPE_DATES_FILE, 'utf-8');
        return JSON.parse(content);
    } catch (error) {
        console.error('Error reading wipe dates file:', error);
        return getDefaultWipeDates();
    }
}

async function writeWipeDates(data: WipeDates) {
    // Use Vercel KV in production
    if (process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN) {
        try {
            const { kv } = await import('@vercel/kv');
            await kv.set(WIPE_DATES_KEY, data);
            return true;
        } catch (error) {
            console.error('Error writing to Vercel KV:', error);
            return false;
        }
    }

    // Fallback to local file system (development)
    try {
        await fs.writeFile(WIPE_DATES_FILE, JSON.stringify(data, null, 2));
        return true;
    } catch (error) {
        console.error('Error writing wipe dates file:', error);
        return false;
    }
}

function getDefaultWipeDates(): WipeDates {
    return {
        nextWipeWindow: 'Awaiting announcement',
        wipeCycleMonths: 3,
        estimatedDaysUntilWipe: 0,
        lastWipeDate: '2025-12-15',
        notes: '',
    };
}

export async function GET(request: Request) {
    try {
        // Vercel's CDN ignores no-store on the request, so the admin editor adds
        // ?fresh=... to skip the cached copy. Visitors see a save within two minutes.
        const fresh = new URL(request.url).searchParams.has('fresh');
        const wipeDates = await readWipeDates();
        return NextResponse.json(wipeDates, {
            headers: { 'Cache-Control': fresh ? 'private, no-store' : 'public, s-maxage=60, stale-while-revalidate=60' },
        });
    } catch (error) {
        console.error('Error fetching wipe dates:', error);
        return NextResponse.json(
            { error: 'Failed to fetch wipe dates' },
            { status: 500, headers: { 'Cache-Control': 'no-store' } }
        );
    }
}

export async function PUT(req: NextRequest) {
    try {
        if (!await verifyAdminSession(req)) {
            return NextResponse.json(
                { error: 'Unauthorized' },
                { status: 401 }
            );
        }

        const body = await req.json().catch(() => null);

        // Validate the structure
        if (
            !body || typeof body.nextWipeWindow !== 'string' || body.nextWipeWindow.length > 128 ||
            typeof body.windowEndsOn !== 'string' ||
            !/^\d{4}-\d{2}-\d{2}$/.test(body.windowEndsOn) ||
            !Number.isFinite(Date.parse(body.windowEndsOn)) ||
            new Date(body.windowEndsOn).toISOString().slice(0,10) !== body.windowEndsOn ||
            body.windowEndsOn < new Date().toISOString().slice(0, 10) ||
            typeof body.wipeCycleMonths !== 'number' ||
            typeof body.estimatedDaysUntilWipe !== 'number' ||
            typeof body.lastWipeDate !== 'string' || body.lastWipeDate.length > 128 ||
            typeof body.notes !== 'string' || body.notes.length > 2000
        ) {
            return NextResponse.json(
                { error: 'Invalid wipe dates format' },
                { status: 400 }
            );
        }

        const wipeDates: WipeDates = {
            nextWipeWindow: body.nextWipeWindow.trim(),
            windowEndsOn: body.windowEndsOn,
            wipeCycleMonths: body.wipeCycleMonths,
            estimatedDaysUntilWipe: body.estimatedDaysUntilWipe,
            lastWipeDate: body.lastWipeDate.trim(),
            notes: body.notes.trim(),
        };

        const success = await writeWipeDates(wipeDates);

        if (!success) {
            return NextResponse.json(
                { error: 'Failed to save wipe dates' },
                { status: 500 }
            );
        }

        return NextResponse.json(wipeDates);
    } catch (error) {
        console.error('Error updating wipe dates:', error);
        return NextResponse.json(
            { error: 'Failed to update wipe dates' },
            { status: 500 }
        );
    }
}
