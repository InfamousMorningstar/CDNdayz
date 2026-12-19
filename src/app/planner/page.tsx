import Planner from './Planner';
import './planner.css';

export const metadata = { title: '3D Base Planner', alternates: { canonical: '/planner' }, description: 'Sketch a DayZ base and estimate wood, wire and nails for BBP, Vanilla or Expansion.' };

export default function PlannerPage() {
  return <Planner />;
}
