import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useChartTheme } from './chartTheme';

export interface RankingHorizontalBarItem {
    id: string;
    name: string;
    value: number;
}

export interface RankingHorizontalBarChartProps {
    data: readonly RankingHorizontalBarItem[];
    metricLabel?: string;
    formatValue: (value: number) => string;
    tickFormatter: (value: number) => string;
    ariaLabel: string;
    emptyMessage?: string;
}

function truncateLabel(value: string, maxLength = 19): string {
    if (value.length <= maxLength) return value;
    return `${value.slice(0, maxLength - 1)}…`;
}

export function RankingHorizontalBarChart({
    data,
    metricLabel = 'Valor',
    formatValue,
    tickFormatter,
    ariaLabel,
    emptyMessage = 'Sem dados para o período selecionado.',
}: RankingHorizontalBarChartProps) {
    const theme = useChartTheme();

    if (data.length === 0) {
        return (
            <div
                className="flex h-56 items-center justify-center rounded-xl border border-dashed border-slate-200 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400"
                role="img"
                aria-label={ariaLabel}
            >
                {emptyMessage}
            </div>
        );
    }

    const height = Math.max(220, data.length * 32 + 40);
    const barColor = theme.isDark
        ? 'var(--color-brand-400, #93add9)'
        : 'var(--color-brand-600, #264075)';

    return (
        <div role="img" aria-label={ariaLabel} className="w-full">
            <ResponsiveContainer width="100%" height={height}>
                <BarChart
                    data={[...data]}
                    layout="vertical"
                    margin={{ top: 4, right: 16, left: 0, bottom: 0 }}
                >
                    <XAxis
                        type="number"
                        tick={{ fill: theme.axisColor, fontSize: 10 }}
                        axisLine={false}
                        tickLine={false}
                        tickCount={4}
                        tickFormatter={(value) => tickFormatter(Number(value))}
                    />
                    <YAxis
                        type="category"
                        dataKey="name"
                        width={112}
                        tick={{ fill: theme.axisColor, fontSize: 11 }}
                        axisLine={false}
                        tickLine={false}
                        tickFormatter={(value) => truncateLabel(String(value))}
                    />
                    <Tooltip
                        cursor={{ fill: theme.gridColor, opacity: 0.35 }}
                        contentStyle={theme.tooltipStyle}
                        itemStyle={theme.tooltipItemStyle}
                        labelStyle={theme.tooltipLabelStyle}
                        formatter={(value) => [formatValue(Number(value)), metricLabel]}
                    />
                    <Bar
                        dataKey="value"
                        fill={barColor}
                        radius={[0, 4, 4, 0]}
                        barSize={14}
                        isAnimationActive={false}
                    />
                </BarChart>
            </ResponsiveContainer>
        </div>
    );
}
