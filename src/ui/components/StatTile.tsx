export interface StatTileProps {
  label: string;
  value: number | string;
}

export function StatTile({ label, value }: StatTileProps) {
  return (
    <div className="cf-stat-tile">
      <span className="cf-stat-value">{value}</span>
      <span className="cf-stat-label">{label}</span>
    </div>
  );
}
