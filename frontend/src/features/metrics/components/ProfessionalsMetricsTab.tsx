import { RankingMetricsView, type RankingMetricsViewProps } from './RankingMetricsView';

export type ProfessionalsMetricsTabProps = Omit<RankingMetricsViewProps, 'kind'>;

export function ProfessionalsMetricsTab(props: ProfessionalsMetricsTabProps) {
    return <RankingMetricsView {...props} kind="professionals" />;
}
