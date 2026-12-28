import type { AdminPresetListProps } from "./admin/adminPresetHelpers";
import { AdminPresetRow } from "./admin/AdminPresetRow";

export const AdminPresetList = ({ adminPresetOfferings, ...rest }: AdminPresetListProps) => {
  if (adminPresetOfferings.length === 0) {
    return <div className="text-muted py-12 text-center text-xs">无行政预选课</div>;
  }

  return (
    <>
      {adminPresetOfferings.map((offering) => (
        <AdminPresetRow key={offering.offerKey} offering={offering} {...rest} />
      ))}
    </>
  );
};
