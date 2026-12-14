"use client";

import { flexRender, getCoreRowModel, useReactTable, type ColumnDef } from "@tanstack/react-table";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const UNSORTABLE = ["rank", "handle"];

/** TanStack Table renders the cells; sorting happens on the server, so a
 *  header click only tells the parent which column was chosen. */
export function SortableTable<T>({
  rows,
  columns,
  sortBy,
  sortDir,
  onSort,
  emptyMessage,
}: {
  rows: T[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  columns: ColumnDef<T, any>[];
  sortBy: string;
  sortDir: "asc" | "desc";
  onSort: (columnId: string) => void;
  emptyMessage?: string;
}) {
  const table = useReactTable({ data: rows, columns, getCoreRowModel: getCoreRowModel() });

  return (
    <div className="overflow-x-auto rounded-md border">
      <Table>
        <TableHeader>
          {table.getHeaderGroups().map((group) => (
            <TableRow key={group.id}>
              {group.headers.map((header) => {
                const sortable = !UNSORTABLE.includes(header.column.id);
                return (
                  <TableHead
                    key={header.id}
                    onClick={sortable ? () => onSort(header.column.id) : undefined}
                    className={sortable ? "cursor-pointer select-none text-right" : undefined}
                  >
                    {flexRender(header.column.columnDef.header, header.getContext())}
                    {sortBy === header.column.id && (sortDir === "desc" ? " ▼" : " ▲")}
                  </TableHead>
                );
              })}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {table.getRowModel().rows.map((row) => (
            <TableRow key={row.id}>
              {row.getVisibleCells().map((cell) => (
                <TableCell
                  key={cell.id}
                  className={UNSORTABLE.includes(cell.column.id) ? undefined : "text-right tabular-nums"}
                >
                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </TableCell>
              ))}
            </TableRow>
          ))}
          {rows.length === 0 && emptyMessage && (
            <TableRow>
              <TableCell colSpan={columns.length} className="py-8 text-center text-muted-foreground">
                {emptyMessage}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
