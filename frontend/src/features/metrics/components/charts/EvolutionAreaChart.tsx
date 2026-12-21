import { useId } from 'react';
import {
    Area,
    AreaChart,
    CartesianGrid,
    Legend,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from 'recharts';
import { useChartTheme } from './chartTheme';

export interface EvolutionAreaSeries {
    key: string;
    name: string;
    color: string;
    formatValue: (value: number) => string;
}

export interface EvolutionAreaChartProps {
    data: readonly Record<string, string | number>[];
    series: readonly EvolutionAreaSeries[];
    xKey?: string;
    yTickFormatter: (value: number) => string;
    height?: number;
    ariaLabel: string;
    emptyMessage?: string;
}

export function EvolutionAreaChart({
    data,
    series,
    xKey = 'label',
    yTickFormatter,
    height = 288,
    ariaLabel,
    emptyMessage = 'Sem dados para o período selecionado.',
}: EvolutionAreaChartProps) {
    const theme = useChartTheme();
    const gradientPrefix = useId().replace(/:/g, '');

    if (data.length === 0) {
        return (
            <div
                className="flex h-72 items-center justify-center rounded-xl border border-dashed border-slate-200 text-sm text-slate-500 dark:border-slate-800 dark:text-slate-400"
                role="img"
                aria-label={ariaLabel}
            >
                {emptyMessage}
            </div>
        );
    }

    const formattersByName = new Map(series.map((item) => [item.name, item.formatValue]));

    return (
        <div role="img" aria-label={ariaLabel} className="w-full">
            <ResponsiveContainer width="100%" height={height}>
                <AreaChart data={[...data]} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
                    <defs>
                        {series.map((item, index) => (
                            <linearGradient
                                key={item.key}
                                id={`${gradientPrefix}-${index}`}
                                x1="0"
                                y1="0"
                                x2="0"
                                y2="1"
                            >
                                <stop offset="5%" stopColor={item.color} stopOpacity={0.28} />
                                <stop offset="95%" stopColor={item.color} stopOpacity={0.02} />
                            </linearGradient>
                        ))}
                    </defs>
                    <CartesianGrid
                        strokeDasharray="3 3"
                        stroke={theme.gridColor}
                        vertical={false}
                    />
                    <XAxis
                        dataKey={xKey}
                        tick={{ fill: theme.axisColor, fontSize: 11 }}
                        axisLine={{ stroke: theme.gridColor }}
                        tickLine={false}
                        minTickGap={24}
                    />
                    <YAxis
                        tick={{ fill: theme.axisColor, fontSize: 11 }}
                        axisLine={false}
                        tickLine={false}
                        width={64}
                        tickFormatter={(value) => yTickFormatter(Number(value))}
                    />
                    <Tooltip
                        contentStyle={theme.tooltipStyle}
                        itemStyle={theme.tooltipItemStyle}
                        labelStyle={theme.tooltipLabelStyle}
                        formatter={(value, name) => {
                            const label = String(name ?? '');
                            const formatter = formattersByName.get(label);
                            const numeric = Number(value);
                            return [
                                formatter && Number.isFinite(numeric)
                                    ? formatter(numeric)
                                    : String(value ?? ''),
                                label,
                            ];
                        }}
                    />
                    <Legend
                        wrapperStyle={{
                            fontSize: 12,
                            color: theme.axisColor,
                            paddingTop: 8,
                        }}
                    />
                    {series.map((item, index) => (
                        <Area
                            key={item.key}
                            type="monotone"
                            dataKey={item.key}
                            name={item.name}
                            stroke={item.color}
                            strokeWidth={2}
                            fill={`url(#${gradientPrefix}-${index})`}
                            dot={false}
                            activeDot={{ r: 4 }}
                            isAnimationActive={false}
                        />
                    ))}
                </AreaChart>
            </ResponsiveContainer>
        </div>
    );
}
