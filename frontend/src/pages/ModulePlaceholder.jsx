import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardContent, CardHeader } from '../components/ui/Card';
import {
  CardSkeleton,
  EmptyState,
  ErrorState,
  PageTransition,
} from '../components/ui/States';
import { useToast } from '../context/ToastContext';

export function ModulePlaceholder({ title, description, icon: Icon = Sparkles }) {
  const { toast } = useToast();
  const [previewState, setPreviewState] = useState('ready');

  return (
    <PageTransition className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Badge variant="accent">Module Shell</Badge>
            <span className="font-mono text-[11px] text-[var(--text-muted)]">
              Ready for page implementation
            </span>
          </div>
          <h2 className="mt-2 text-xl font-semibold tracking-tight text-[var(--text-primary)]">
            {title}
          </h2>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">{description}</p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant={previewState === 'ready' ? 'primary' : 'secondary'}
            onClick={() => setPreviewState('ready')}
          >
            Empty State
          </Button>
          <Button
            size="sm"
            variant={previewState === 'loading' ? 'primary' : 'secondary'}
            onClick={() => setPreviewState('loading')}
          >
            Skeleton
          </Button>
          <Button
            size="sm"
            variant={previewState === 'error' ? 'primary' : 'secondary'}
            onClick={() => setPreviewState('error')}
          >
            Error State
          </Button>
        </div>
      </div>

      {previewState === 'loading' && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <CardSkeleton lines={3} />
          <CardSkeleton lines={3} />
          <CardSkeleton lines={3} />
        </div>
      )}

      {previewState === 'error' && (
        <ErrorState
          title={`${title} encountered a sample error state`}
          description="Demonstrating the global ErrorState component with retry action and toast feedback."
          onRetry={() => {
            setPreviewState('ready');
            toast({
              title: 'Recovered cleanly',
              description: `${title} state reset.`,
              variant: 'success',
            });
          }}
        />
      )}

      {previewState === 'ready' && (
        <Card>
          <CardHeader
            title={`${title} Workspace`}
            description="Shell verified with sidebar, header, theme toggle, and transitions."
          />
          <CardContent>
            <EmptyState
              icon={Icon}
              title={`${title} page will be built next`}
              description="The global design system, navigation shell, loading skeletons, error states, and toasts are active. Next, we will build each module page individually with its own tailored layout."
              action={
                <Button
                  size="sm"
                  onClick={() =>
                    toast({
                      title: `${title} selected`,
                      description: 'Ready to implement this module in the next step.',
                      variant: 'info',
                    })
                  }
                >
                  Test Toast Notification
                </Button>
              }
            />
          </CardContent>
        </Card>
      )}
    </PageTransition>
  );
}
