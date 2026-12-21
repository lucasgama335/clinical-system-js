import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatPercent } from '@/features/metrics/utils/metricsFormatters';
import { METRICS_CHART_PALETTE, useChartTheme } from './chartTheme';

export interface DepartmentShareBarItem {
    id: string;
    name: string;
    sharePct: number;
    value: number;
    isUnassigned?: boolean;
}

export interface DepartmentShareBarChartProps {
    items: readonly DepartmentShareBarItem[];
    formatValue: (value: number) => string;
    ariaLabel: string;
    emptyMessage?: string;
}

const SHARE_X_TICKS = [0, 50, 100];

export function DepartmentShareBarChart({
    items,
    formatValue,
    ariaLabel,
    emptyMessage = 'Sem dados para o período selecionado.',
}: DepartmentShareBarChartProps) {
    const theme = useChartTheme();
    const positiveItems = items.filter((item) => item.sharePct > 0);

    if (positiveItems.length === 0) {
        return (
            <div
                className="flex h-24 items-center justify-center rounded-xl border border-dashed border-slate-200 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400"
                role="img"
                aria-label={ariaLabel}
            >
                {emptyMessage}
            </div>
        );
    }

    const chartRow: Record<string, string | number> = { label: 'Participação' };
    const itemByName = new Map<string, DepartmentShareBarItem>();

    positiveItems.forEach((item) => {
        chartRow[item.id] = item.sharePct;
        itemByName.set(item.name, item);
    });

    const coloredItems = positiveItems.map((item, index) => {
        const color = item.isUnassigned
            ? '#94a3b8'
            : METRICS_CHART_PALETTE[index % METRICS_CHART_PALETTE.length];
        return { ...item, color };
    });

    return (
        <div className="space-y-3" role="img" aria-label={ariaLabel}>
            <ResponsiveContainer width="100%" height={64}>
                <BarChart
                    data={[chartRow]}
                    layout="vertical"
                    margin={{ top: 6, right: 4, left: 0, bottom: 0 }}
                >
                    <XAxis
                        type="number"
                        domain={[0, 100]}
                        ticks={SHARE_X_TICKS}
                        tick={{ fill: theme.axisColor, fontSize: 10 }}
                        axisLine={false}
                        tickLine={false}
                        tickFormatter={(value) => `${Number(value)}%`}
                    />
                    <YAxis type="category" dataKey="label" hide />
                    <Tooltip
                        cursor={{ fill: theme.gridColor, opacity: 0.35 }}
                        contentStyle={theme.tooltipStyle}
                        itemStyle={theme.tooltipItemStyle}
                        labelStyle={theme.tooltipLabelStyle}
                        formatter={(value, name) => {
                            const label = String(name ?? '');
                            const matched = itemByName.get(label);
                            const pct = Number(value);
                            return [
                                `${formatPercent(pct)} · ${formatValue(matched?.value ?? 0)}`,
                                label,
                            ];
                        }}
                    />
                    {coloredItems.map((item, index) => (
                        <Bar
                            key={item.id}
                            dataKey={item.id}
                            name={item.name}
                            stackId="share"
                            fill={item.color}
                            barSize={18}
                            radius={
                                coloredItems.length === 1
                                    ? 4
                                    : index === 0
                                      ? [4, 0, 0, 4]
                                      : index === coloredItems.length - 1
                                        ? [0, 4, 4, 0]
                                        : undefined
                            }
                            isAnimationActive={false}
                        />
                    ))}
                </BarChart>
            </ResponsiveContainer>

            <ul className="grid grid-cols-1 gap-x-4 gap-y-1.5 sm:grid-cols-2">
                {coloredItems.map((item) => (
                    <li
                        key={item.id}
                        title={`${item.name}: ${formatPercent(item.sharePct)} · ${formatValue(item.value)}`}
                        className="flex items-center justify-between gap-2 text-xs"
                    >
                        <span className="flex min-w-0 items-center gap-1.5">
                            <span
                                className="h-2 w-2 shrink-0 rounded-full"
                                style={{ backgroundColor: item.color }}
                                aria-hidden="true"
                            />
                            <span className="truncate text-slate-600 dark:text-slate-300">
                                {item.name}
                            </span>
                        </span>
                        <span className="shrink-0 font-medium tabular-nums text-slate-800 dark:text-slate-100">
                            {formatPercent(item.sharePct)}
                        </span>
                    </li>
                ))}
            </ul>
        </div>
    );
}
