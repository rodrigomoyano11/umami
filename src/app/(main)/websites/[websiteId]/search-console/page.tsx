import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getConfig } from '@/lib/config';
import { SearchConsolePage } from './SearchConsolePage';

export default async function Page({ params }: { params: Promise<{ websiteId: string }> }) {
  const { websiteId } = await params;
  const { cloudMode, searchConsoleWebsiteId } = getConfig();

  if (!cloudMode && searchConsoleWebsiteId !== websiteId) {
    notFound();
  }

  return <SearchConsolePage websiteId={websiteId} />;
}

export const metadata: Metadata = {
  title: 'Searches',
};
