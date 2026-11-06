import { useMemo, useState } from 'react';
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
} from '@tanstack/react-table';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Search } from 'lucide-react';

const confidenceTone = (value) => (value >= 85 ? 'bg-emerald-400' : value >= 60 ? 'bg-amber-300' : 'bg-rose-400');

/** Tabla de predicciones con orden por columna, búsqueda y paginación (TanStack Table). */
const PredictionsTable = ({ rows }) => {
  const [sorting, setSorting] = useState([{ id: 'time', desc: true }]);
  const [filter, setFilter] = useState('');

  const data = useMemo(() => rows.map((row, index) => ({
    id: `${row.timestamp}-${index}`,
    time: row.timestamp || '',
    sign: String(row.sign || row.prediction || 'Sin dato'),
    confidence: Math.round(Number(row.confidence ?? row.probability ?? 0) * 100),
    latency: Number(row.inference_ms) || 0,
  })), [rows]);

  const columns = useMemo(() => [
    { accessorKey: 'time', header: 'Hora', cell: (info) => info.getValue() || '--' },
    { accessorKey: 'sign', header: 'Seña', cell: (info) => <span className="font-black text-white">{info.getValue()}</span> },
    {
      accessorKey: 'confidence',
      header: 'Confianza',
      cell: (info) => (
        <span className="flex items-center gap-2">
          <span className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-800" aria-hidden="true">
            <span className={`block h-full rounded-full ${confidenceTone(info.getValue())}`} style={{ width: `${info.getValue()}%` }} />
          </span>
          <span className="w-9 font-bold">{info.getValue()}%</span>
        </span>
      ),
    },
    { accessorKey: 'latency', header: 'Latencia', cell: (info) => (info.getValue() ? `${info.getValue()} ms` : '--') },
  ], []);

  // TanStack Table no es memoizable por el compilador de React; el componente es pequeño y no se pasa a hijos memoizados.
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data,
    columns,
    state: { sorting, globalFilter: filter },
    onSortingChange: setSorting,
    onGlobalFilterChange: setFilter,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize: 8 } },
  });

  if (rows.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-white/10 px-4 py-8 text-center text-sm text-slate-400">
        Aún no hay predicciones registradas. Inicia el reconocimiento para ver el historial aquí.
      </p>
    );
  }

  return (
    <div>
      <div className="relative mb-3 max-w-xs">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
        <input
          type="search"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          placeholder="Buscar seña u hora"
          aria-label="Buscar en las predicciones"
          className="w-full rounded-xl border border-white/10 bg-slate-950/50 py-2 pl-9 pr-3 text-sm text-white outline-none placeholder:text-slate-500 focus:border-sky-400"
        />
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] text-left text-sm">
          <caption className="sr-only">Predicciones del modelo; los encabezados permiten ordenar la tabla</caption>
          <thead className="text-xs uppercase text-slate-400">
            {table.getHeaderGroups().map((group) => (
              <tr key={group.id}>
                {group.headers.map((header) => {
                  const sorted = header.column.getIsSorted();
                  return (
                    <th key={header.id} scope="col" aria-sort={sorted === 'asc' ? 'ascending' : sorted === 'desc' ? 'descending' : 'none'} className="py-2 pr-3">
                      <button type="button" onClick={header.column.getToggleSortingHandler()} className="inline-flex items-center gap-1 font-black uppercase tracking-wide hover:text-white">
                        {flexRender(header.column.columnDef.header, header.getContext())}
                        {sorted === 'asc' && <ArrowUp className="h-3 w-3" aria-hidden="true" />}
                        {sorted === 'desc' && <ArrowDown className="h-3 w-3" aria-hidden="true" />}
                      </button>
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody className="divide-y divide-white/5">
            {table.getRowModel().rows.length === 0 && (
              <tr><td colSpan={4} className="py-6 text-center text-slate-400">Ninguna predicción coincide con la búsqueda.</td></tr>
            )}
            {table.getRowModel().rows.map((row) => (
              <tr key={row.id} className="text-slate-300 transition-colors hover:bg-white/[0.03]">
                {row.getVisibleCells().map((cell) => (
                  <td key={cell.id} className="py-2 pr-3">{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {table.getPageCount() > 1 && (
        <div className="mt-3 flex items-center justify-between text-xs text-slate-400">
          <span>Página {table.getState().pagination.pageIndex + 1} de {table.getPageCount()}</span>
          <div className="flex gap-1">
            <button type="button" onClick={() => table.previousPage()} disabled={!table.getCanPreviousPage()} aria-label="Página anterior" className="icon-chip"><ChevronLeft className="h-4 w-4" /></button>
            <button type="button" onClick={() => table.nextPage()} disabled={!table.getCanNextPage()} aria-label="Página siguiente" className="icon-chip"><ChevronRight className="h-4 w-4" /></button>
          </div>
        </div>
      )}
    </div>
  );
};

export default PredictionsTable;
