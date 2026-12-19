import { unstable_cache } from 'next/cache';
import { prisma } from '@/lib/db';
import { CACHE_REVALIDATE_SECONDS, CACHE_TAG_GAME_COUNT, CACHE_TAG_LOST_FLEET_COUNT } from '@/lib/cache';
import Link from 'next/link';
import SearchForm from '@/components/SearchForm';

// The finished-game count changes only when the daily collector adds games, so
// a stale value is harmless. Render the page statically and revalidate daily in
// the background — visitors never wait on a DB query (or a Neon cold start).
// NOTE: route segment config must be a statically-analyzable literal — Next.js
// can't resolve an imported constant here, so this is hardcoded to match
// CACHE_REVALIDATE_SECONDS (86400).
export const revalidate = 86400;

const getGameCount = unstable_cache(
  () => prisma.game.count({ where: { isComplete: true, isLostFleet: false } }),
  ['finished-game-count'],
  { revalidate: CACHE_REVALIDATE_SECONDS, tags: [CACHE_TAG_GAME_COUNT] }
);

const getLostFleetCount = unstable_cache(
  () => prisma.game.count({ where: { isLostFleet: true, isComplete: true } }),
  ['lost-fleet-game-count'],
  { revalidate: CACHE_REVALIDATE_SECONDS, tags: [CACHE_TAG_LOST_FLEET_COUNT] }
);

export default async function Home() {
  const [gameCount, lostFleetGameCount] = await Promise.all([getGameCount(), getLostFleetCount()]);

  return (
    <div className="min-h-screen bg-gradient-to-b from-gray-50 to-gray-100 py-3">
      <div className="container mx-auto px-4">
        <SearchForm />
        <p className="text-center text-gray-500 text-sm mt-4">
          {gameCount.toLocaleString()} base games ({lostFleetGameCount.toLocaleString()} Lost Fleet)
          {' · '}
          <Link href="/import" className="text-blue-600 hover:underline">
            Import a replay from BGA
          </Link>
        </p>
      </div>
    </div>
  );
}
