import { cn } from '@/shared/utils/cn';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Bold, Italic, List, ListOrdered, Redo2, Underline, Undo2 } from 'lucide-react';
import { useEffect, useId } from 'react';

export interface EmailBodyEditorVariable {
    key: string;
    label: string;
}

interface EmailBodyEditorProps {
    value: string;
    onChange: (html: string) => void;
    variables: EmailBodyEditorVariable[];
    ariaLabel?: string;
}

interface ToolbarButtonProps {
    label: string;
    active?: boolean;
    disabled?: boolean;
    onClick: () => void;
    children: React.ReactNode;
}

function ToolbarButton({ label, active, disabled, onClick, children }: ToolbarButtonProps) {
    return (
        <button
            type="button"
            title={label}
            aria-label={label}
            aria-pressed={active || undefined}
            disabled={disabled}
            onMouseDown={(event) => event.preventDefault()}
            onClick={onClick}
            className={cn(
                'inline-flex h-9 w-9 items-center justify-center rounded-lg border text-slate-600 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-40',
                active
                    ? 'border-brand-300 bg-brand-50 text-brand-800 dark:border-brand-700 dark:bg-brand-500/20 dark:text-brand-200'
                    : 'border-transparent hover:border-slate-200 hover:bg-slate-100 dark:hover:border-slate-700 dark:hover:bg-slate-800',
            )}
        >
            {children}
        </button>
    );
}

function normalizeHtmlForCompare(html: string): string {
    return html.trim();
}

/**
 * Editor rico (Tiptap) para o corpo HTML do e-mail alternativo.
 * Emite HTML simples compatível com a allowlist do backend (p, strong, em, u, listas, links e títulos).
 */
export function EmailBodyEditor({ value, onChange, variables, ariaLabel = 'Conteúdo do e-mail' }: EmailBodyEditorProps) {
    const editorId = useId();
    const editor: Editor | null = useEditor({
        extensions: [
            StarterKit.configure({
                heading: { levels: [1, 2, 3] },
                code: false,
                codeBlock: false,
                strike: false,
                horizontalRule: false,
                link: {
                    openOnClick: false,
                    autolink: true,
                    HTMLAttributes: {
                        target: '_blank',
                        rel: 'noopener noreferrer',
                    },
                },
                trailingNode: false,
                dropcursor: false,
                gapcursor: false,
            }),
        ],
        content: value || '',
        editorProps: {
            attributes: {
                id: editorId,
                role: 'textbox',
                'aria-multiline': 'true',
                'aria-label': ariaLabel,
                class: 'min-h-[160px] max-h-[42dvh] overflow-y-auto px-4 py-3 text-sm leading-relaxed text-slate-800 outline-none dark:text-slate-100 [&_h1]:mt-3 [&_h1]:mb-2 [&_h1]:text-lg [&_h1]:font-bold [&_h1]:text-slate-900 dark:[&_h1]:text-white [&_h2]:mt-3 [&_h2]:mb-2 [&_h2]:text-base [&_h2]:font-semibold [&_h2]:text-slate-900 dark:[&_h2]:text-white [&_h3]:mt-2 [&_h3]:mb-1 [&_h3]:text-sm [&_h3]:font-semibold [&_p]:my-1.5 [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_blockquote]:my-2 [&_blockquote]:border-l-4 [&_blockquote]:border-slate-300 [&_blockquote]:pl-3 [&_blockquote]:italic [&_blockquote]:text-slate-600 dark:[&_blockquote]:border-slate-600 dark:[&_blockquote]:text-slate-300 [&_a]:text-brand-700 [&_a]:underline dark:[&_a]:text-brand-300',
            },
        },
        onUpdate: ({ editor: current }) => {
            onChange(current.isEmpty ? '' : current.getHTML());
        },
    });

    useEffect(() => {
        if (!editor) return;
        const currentHtml = editor.isEmpty ? '' : editor.getHTML();
        if (normalizeHtmlForCompare(currentHtml) === normalizeHtmlForCompare(value)) return;
        editor.commands.setContent(value || '', { emitUpdate: false });
    }, [editor, value]);

    if (!editor) {
        return (
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-8 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-400">
                Carregando editor...
            </div>
        );
    }

    return (
        <div className="space-y-1.5">
            <span className="block text-sm font-medium text-slate-700 dark:text-slate-200">
                Conteúdo do e-mail
            </span>
            <div className="overflow-hidden rounded-xl border border-slate-300 bg-white focus-within:border-brand-600 dark:border-slate-700 dark:bg-slate-900 dark:focus-within:border-brand-500">
                <div
                    role="toolbar"
                    aria-label="Formatação do conteúdo do e-mail"
                    className="flex flex-wrap items-center gap-1 border-b border-slate-200 bg-slate-50/80 p-1.5 dark:border-slate-800 dark:bg-slate-950/50"
                >
                    <ToolbarButton
                        label="Negrito"
                        active={editor.isActive('bold')}
                        onClick={() => editor.chain().focus().toggleBold().run()}
                    >
                        <Bold className="h-4 w-4" aria-hidden="true" />
                    </ToolbarButton>
                    <ToolbarButton
                        label="Itálico"
                        active={editor.isActive('italic')}
                        onClick={() => editor.chain().focus().toggleItalic().run()}
                    >
                        <Italic className="h-4 w-4" aria-hidden="true" />
                    </ToolbarButton>
                    <ToolbarButton
                        label="Sublinhado"
                        active={editor.isActive('underline')}
                        onClick={() => editor.chain().focus().toggleUnderline().run()}
                    >
                        <Underline className="h-4 w-4" aria-hidden="true" />
                    </ToolbarButton>
                    <span className="mx-1 h-5 w-px bg-slate-200 dark:bg-slate-700" aria-hidden="true" />
                    <ToolbarButton
                        label="Lista com marcadores"
                        active={editor.isActive('bulletList')}
                        onClick={() => editor.chain().focus().toggleBulletList().run()}
                    >
                        <List className="h-4 w-4" aria-hidden="true" />
                    </ToolbarButton>
                    <ToolbarButton
                        label="Lista numerada"
                        active={editor.isActive('orderedList')}
                        onClick={() => editor.chain().focus().toggleOrderedList().run()}
                    >
                        <ListOrdered className="h-4 w-4" aria-hidden="true" />
                    </ToolbarButton>
                    <span className="mx-1 h-5 w-px bg-slate-200 dark:bg-slate-700" aria-hidden="true" />
                    <ToolbarButton
                        label="Desfazer"
                        disabled={!editor.can().chain().focus().undo().run()}
                        onClick={() => editor.chain().focus().undo().run()}
                    >
                        <Undo2 className="h-4 w-4" aria-hidden="true" />
                    </ToolbarButton>
                    <ToolbarButton
                        label="Refazer"
                        disabled={!editor.can().chain().focus().redo().run()}
                        onClick={() => editor.chain().focus().redo().run()}
                    >
                        <Redo2 className="h-4 w-4" aria-hidden="true" />
                    </ToolbarButton>
                </div>
                <EditorContent editor={editor} />
                <div className="border-t border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/40">
                    <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">Inserir dado no e-mail</p>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        Clique para inserir no ponto em que o cursor está. O layout padrão (cabeçalho, botão e rodapé) é aplicado no envio.
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1">
                        {variables.map((variable) => (
                            <button
                                key={variable.key}
                                type="button"
                                title={`Inserir ${variable.label}`}
                                aria-label={`Inserir ${variable.label}`}
                                onMouseDown={(event) => event.preventDefault()}
                                onClick={() => {
                                    editor.chain().focus().insertContent(`{{${variable.key}}}`).run();
                                }}
                                className="rounded-md border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-600 transition-colors hover:border-brand-300 hover:bg-brand-50 hover:text-brand-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-brand-700 dark:hover:bg-brand-500/15 dark:hover:text-brand-200 cursor-pointer"
                            >
                                {`{{${variable.key}}}`}
                            </button>
                        ))}
                    </div>
                </div>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
                Use os mesmos dados das mensagens. Tags simples como parágrafos, negrito, itálico e listas são aceitas; scripts e estilos são removidos.
            </p>
        </div>
    );
}
