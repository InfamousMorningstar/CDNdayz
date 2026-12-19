import { Metadata } from 'next';
import { WikiExperience } from '@/components/wiki/WikiExperience';
import './manual.css';

export const metadata: Metadata = {
  title: "Mod Wiki: Terje Medicine & BoomLay's Things",
  alternates: { canonical: '/terje-wiki' },
  description:
    "CDN field manuals for Hardcore Hashima: the Terje Medicine condition guide plus the BoomLay's Things furniture and crafting reference.",
};

export default function WikiPage() {
  return <WikiExperience />;
}
