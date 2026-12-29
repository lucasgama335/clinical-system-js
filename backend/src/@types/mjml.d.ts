declare module 'mjml' {
    export interface MjmlError {
        line?: number;
        message: string;
        formattedMessage?: string;
        severity?: string;
    }

    export interface MjmlParseResult {
        html: string;
        errors: MjmlError[];
    }

    export default function mjml2html(input: string, options?: Record<string, unknown>): Promise<MjmlParseResult>;
}
