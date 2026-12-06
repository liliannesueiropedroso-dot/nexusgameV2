import React from 'react';
import { AlertTriangle, FolderOpen, Trash2 } from 'lucide-react';

interface EditorErrorBoundaryProps {
  projectId: string;
  projectName: string;
  onBackToProjects: () => void;
  onDeleteProject: (projectId: string) => void;
  children: React.ReactNode;
}

interface EditorErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  confirmDelete: boolean;
}

export class EditorErrorBoundary extends React.Component<
  EditorErrorBoundaryProps,
  EditorErrorBoundaryState
> {
  constructor(props: EditorErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
      confirmDelete: false,
    };
  }

  static getDerivedStateFromError(error: unknown): EditorErrorBoundaryState {
    const message =
      error instanceof Error
        ? error.message
        : 'Error inesperado al cargar el proyecto en el editor.';
    return {
      hasError: true,
      errorMessage: message,
      confirmDelete: false,
    };
  }

  componentDidUpdate(prevProps: EditorErrorBoundaryProps): void {
    if (prevProps.projectId !== this.props.projectId && this.state.hasError) {
      this.setState({ hasError: false, errorMessage: '', confirmDelete: false });
    }
  }

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="flex h-full w-full items-center justify-center bg-[#141416] p-6 text-zinc-100">
        <div className="w-full max-w-lg rounded-lg border border-red-500/40 bg-[#19191d] p-6 shadow-2xl">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-red-500/40 bg-red-500/15 text-red-400">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-base font-semibold text-zinc-100">
                No se pudo continuar con el proyecto &ldquo;{this.props.projectName}&rdquo;
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                El proyecto presentó un fallo o contiene datos dañados. El motor y el resto de tus
                proyectos siguen intactos: puedes volver al gestor de proyectos o eliminar este
                proyecto.
              </p>
              {this.state.errorMessage ? (
                <p className="mt-3 rounded border border-[#2c2c34] bg-[#131317] px-3 py-2 font-mono text-[11px] text-red-300 break-words">
                  {this.state.errorMessage}
                </p>
              ) : null}
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-end gap-2.5">
            {this.state.confirmDelete ? (
              <div className="flex flex-wrap items-center gap-2 rounded-md border border-red-500/40 bg-red-950/30 px-3 py-1.5">
                <span className="text-[11px] font-medium text-red-200">
                  ¿Eliminar definitivamente?
                </span>
                <button
                  type="button"
                  onClick={() => this.setState({ confirmDelete: false })}
                  className="rounded border border-[#3a3a46] bg-[#222229] px-2.5 py-1 text-[11px] text-zinc-200 hover:bg-[#2c2c35]"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    this.setState({ hasError: false, errorMessage: '', confirmDelete: false });
                    this.props.onDeleteProject(this.props.projectId);
                  }}
                  className="inline-flex items-center gap-1 rounded bg-red-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-red-500"
                >
                  <Trash2 className="h-3 w-3" />
                  Confirmar eliminación
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => this.setState({ confirmDelete: true })}
                className="inline-flex items-center gap-1.5 rounded border border-red-500/40 bg-red-600/20 px-3.5 py-2 text-xs font-medium text-red-300 hover:bg-red-600/35 hover:text-white"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Eliminar proyecto dañado
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, errorMessage: '', confirmDelete: false });
                this.props.onBackToProjects();
              }}
              className="inline-flex items-center gap-1.5 rounded bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              Volver a Proyectos
            </button>
          </div>
        </div>
      </div>
    );
  }
}
