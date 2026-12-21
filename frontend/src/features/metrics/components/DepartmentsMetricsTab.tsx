import { RankingMetricsView, type RankingMetricsViewProps } from './RankingMetricsView';

export type DepartmentsMetricsTabProps = Omit<RankingMetricsViewProps, 'kind'>;

export function DepartmentsMetricsTab(props: DepartmentsMetricsTabProps) {
    return <RankingMetricsView {...props} kind="departments" />;
}
