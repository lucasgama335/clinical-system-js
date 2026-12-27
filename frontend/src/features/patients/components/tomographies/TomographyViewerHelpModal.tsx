import { Button } from '@/shared/components/ui/Button';
import { Modal } from '@/shared/components/ui/Modal';
import {
    Crosshair,
    Layers,
    MousePointerClick,
    Palette,
    SlidersHorizontal,
} from 'lucide-react';
import type { ReactNode } from 'react';

interface TomographyViewerHelpModalProps {
    onClose: () => void;
}

interface HelpSectionProps {
    icon: typeof Layers;
    title: string;
    children: ReactNode;
}

function HelpSection({ icon: Icon, title, children }: HelpSectionProps) {
    return (
        <section className="space-y-2">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700 dark:bg-brand-950/60 dark:text-brand-300">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                {title}
            </h3>
            <div className="space-y-1 pl-9 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {children}
            </div>
        </section>
    );
}

function ItemList({ items }: { items: ReactNode[] }) {
    return (
        <ul className="list-disc space-y-1 pl-4 marker:text-slate-400 dark:marker:text-slate-500">
            {items.map((item, index) => (
                <li key={index}>{item}</li>
            ))}
        </ul>
    );
}

export function TomographyViewerHelpModal({ onClose }: TomographyViewerHelpModalProps) {
    return (
        <Modal
            open
            onClose={onClose}
            title="Como usar o visualizador DICOM"
            description="Guia rápido para navegar pelas imagens e usar as ferramentas."
            size="lg"
        >
            <div className="space-y-5">
                <HelpSection icon={Layers} title="Vistas e séries">
                    <ItemList
                        items={[
                            <>
                                <strong>Série</strong>: escolhe qual série do estudo será
                                exibida.
                            </>,
                            <>
                                <strong>MPR + 3D</strong>: exibe ao mesmo tempo as vistas{' '}
                                <strong>Axial</strong>, <strong>Sagital</strong>,{' '}
                                <strong>Coronal</strong> e o <strong>modelo 3D</strong> (disponível
                                para séries volumétricas).
                            </>,
                            <>
                                <strong>2D</strong>: exibe um corte por vez, com controle
                                deslizante na parte inferior.
                            </>,
                            <>
                                As linhas azuis sobre os planos indicam a posição do corte atual
                                nos demais planos.
                            </>,
                        ]}
                    />
                </HelpSection>

                <HelpSection icon={MousePointerClick} title="Navegação">
                    <ItemList
                        items={[
                            <>
                                <strong>Roda do mouse</strong> sobre as vistas axial, sagital ou
                                coronal: avança ou retrocede os cortes.
                            </>,
                            <>
                                <strong>Arraste no modelo 3D</strong>: gira o modelo. Use a roda
                                do mouse para ampliar ou reduzir.
                            </>,
                            <>
                                No modo <strong>2D</strong>, use o controle deslizante abaixo da
                                imagem para trocar de corte.
                            </>,
                        ]}
                    />
                </HelpSection>

                <HelpSection icon={SlidersHorizontal} title="Ferramentas">
                    <ItemList
                        items={[
                            <>
                                <strong>Janela/Nível</strong>: arraste com o botão esquerdo sobre a
                                imagem para ajustar contraste e brilho. O botão direito aciona o
                                zoom e o botão do meio move a imagem.
                            </>,
                            <>
                                <strong>Zoom</strong>: arraste com o botão esquerdo para ampliar
                                ou reduzir a imagem.
                            </>,
                            <>
                                <strong>Mover</strong>: arraste com o botão esquerdo para
                                deslocar a imagem.
                            </>,
                            <>
                                <strong>Medir</strong>: clique e arraste para medir uma distância.
                            </>,
                            <>
                                <strong>Referência MPR</strong>: mova as linhas de referência
                                entre os planos para navegar pelos cortes (disponível em MPR + 3D).
                            </>,
                            <>
                                As ferramentas atuam nas vistas axial, sagital e coronal; o modelo
                                3D responde ao arraste para rotação e à roda do mouse para zoom.
                            </>,
                        ]}
                    />
                </HelpSection>

                <HelpSection icon={Palette} title="Anotações">
                    <ItemList
                        items={[
                            <>
                                Clique em <strong>Anotação</strong> na barra de ferramentas para
                                ativar o modo de desenho e exibir o menu de anotações.
                            </>,
                            <>
                                Escolha o tipo (<strong>Caneta</strong>,{' '}
                                <strong>Retângulo</strong>, <strong>Elipse</strong>,{' '}
                                <strong>Seta</strong> ou <strong>Texto</strong>), a cor e a
                                espessura do traço e desenhe sobre as vistas axial, sagital,
                                coronal ou 2D.
                            </>,
                            <>
                                Com a ferramenta <strong>Texto</strong>, digite no campo que
                                aparece e confirme com <strong>Enter</strong> (Esc cancela).
                            </>,
                            <>
                                <strong>Desfazer</strong> e <strong>Refazer</strong> percorrem o
                                histórico de anotações; <strong>Limpar</strong> remove todas as
                                anotações.
                            </>,
                            <>
                                As anotações acompanham o zoom, o deslocamento e ficam vinculadas
                                ao corte em que foram desenhadas.
                            </>,
                            <>
                                As anotações são salvas automaticamente e restauradas ao reabrir
                                o estudo.
                            </>,
                        ]}
                    />
                </HelpSection>

                <HelpSection icon={Crosshair} title="Presets e reset">
                    <ItemList
                        items={[
                            <>
                                <strong>Presets</strong>: abre a lista de janelas pré-definidas
                                (Pulmão, Mediastino, Osso, Encéfalo, Dente, Endodontia e
                                Panorâmico), aplicadas às vistas axial, sagital e coronal.
                            </>,
                            <>
                                <strong>Resetar</strong>: restaura a janela/nível original e a
                                posição e o zoom das vistas, incluindo o enquadramento do modelo
                                3D.
                            </>,
                        ]}
                    />
                </HelpSection>

                <div className="flex justify-end border-t border-slate-200 pt-4 dark:border-slate-800">
                    <Button type="button" onClick={onClose}>
                        Fechar
                    </Button>
                </div>
            </div>
        </Modal>
    );
}
