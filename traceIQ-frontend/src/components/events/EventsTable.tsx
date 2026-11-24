import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table';
import { RelativeTime } from '../shared/RelativeTime';
import { ActionBadge } from '../shared/Badges';

interface AuditEvent {
  id: string;
  createdAt: string;
  actor: string;
  action: string;
  sourceService: string;
}

const columnHelper = createColumnHelper<AuditEvent>();

const columns = [
  columnHelper.accessor('createdAt', {
    header: 'When',
    cell: info => <RelativeTime date={info.getValue()} />,
  }),
  columnHelper.accessor('actor', {
    header: 'Person',
    cell: info => <span className="font-mono text-[13px] text-primary">{info.getValue()}</span>,
  }),
  columnHelper.accessor('action', {
    header: 'Action',
    cell: info => <ActionBadge action={info.getValue()} />,
  }),
  columnHelper.accessor('sourceService', {
    header: 'Service',
    cell: info => <span className="font-mono text-[12.5px] text-muted">{info.getValue()}</span>,
  }),
];

interface EventsTableProps {
  data: AuditEvent[];
  onRowClick: (event: AuditEvent) => void;
}

export function EventsTable({ data, onRowClick }: EventsTableProps) {
  const table = useReactTable({ data, columns, getCoreRowModel: getCoreRowModel() });

  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left">
        <thead>
          {table.getHeaderGroups().map(hg => (
            <tr key={hg.id} className="border-b border-border">
              {hg.headers.map(h => (
                <th key={h.id} scope="col" className="whitespace-nowrap px-5 py-3 text-[12.5px] font-medium text-muted">
                  {h.isPlaceholder ? null : flexRender(h.column.columnDef.header, h.getContext())}
                </th>
              ))}
            </tr>
          ))}
        </thead>
        <tbody>
          {table.getRowModel().rows.map(row => (
            <tr
              key={row.id}
              onClick={() => onRowClick(row.original)}
              // Rows open the event's details; Enter does the same for keyboard users.
              onKeyDown={e => { if (e.key === 'Enter') onRowClick(row.original); }}
              tabIndex={0}
              className="cursor-pointer border-b border-border-muted transition-colors last:border-b-0 hover:bg-hover focus-visible:bg-hover focus-visible:outline-none"
            >
              {row.getVisibleCells().map(cell => (
                <td key={cell.id} className="whitespace-nowrap px-5 py-3 text-[13.5px]">
                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
