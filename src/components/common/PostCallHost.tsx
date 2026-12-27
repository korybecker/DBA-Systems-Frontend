/**
 * frontend/src/components/common/PostCallHost.tsx
 *
 * Global Phase 2D post-call host mounted in Layout. Replaces the Phase 2C
 * separate callback resolution prompt: a single unified post-call panel for
 * direct/inbound calls plus the persistent outstanding-outcomes indicator and
 * resume list (server-persisted across refresh/logout/sessions).
 */

import { usePostCallHost } from '../../hooks/usePostCallHost';
import { postCallPrompt } from '../../lib/postCallQueue';
import { Alert, Badge, Button, Card, CardBody, LoadingBlock } from '../ui';
import { PostCallForm } from './PostCallForm';

export function PostCallHost() {
  const host = usePostCallHost(postCallPrompt.value);
  const {
    prompt,
    context,
    loadingContext,
    contextError,
    outstanding,
    outstandingLoading,
    showOutstandingList,
    setShowOutstandingList,
    notice,
    minimizePrompt,
    openOutstandingItem,
    handleSubmitted,
    operators,
  } = host;

  return (
    <>
      {notice && (
        <div className="fixed top-20 right-4 z-[9500]" role="status" aria-live="polite">
          <Alert variant="info" className="shadow-lg text-sm" testId="post-call-notice">
            {notice}
          </Alert>
        </div>
      )}

      {/* Active unified post-call panel (direct/inbound/callback/resume). */}
      {prompt && (
        <div
          className="fixed bottom-4 right-4 z-[60] w-[min(620px,94vw)] max-h-[86vh] overflow-y-auto"
          data-testid="post-call-host"
        >
          {loadingContext && !context ? (
            <Card className="border border-base-300 shadow-2xl">
              <CardBody className="p-4">
                <LoadingBlock message="Loading post-call details…" />
              </CardBody>
            </Card>
          ) : contextError ? (
            <Card className="border border-base-300 shadow-2xl">
              <CardBody className="p-4 space-y-3">
                <Alert variant="error" className="text-sm">
                  {contextError}
                </Alert>
                <div className="flex justify-end gap-2">
                  <Button variant="ghost" size="sm" onClick={minimizePrompt}>
                    Close
                  </Button>
                </div>
              </CardBody>
            </Card>
          ) : context ? (
            <div className="shadow-2xl rounded-box">
              <PostCallForm
                context={context}
                surface={context.direction === 'inbound' ? 'inbound' : 'direct'}
                operators={operators}
                onSubmitted={(result) => handleSubmitted(result)}
                onCancel={minimizePrompt}
              />
            </div>
          ) : null}
        </div>
      )}

      {/* Persistent outstanding outcomes indicator (hidden while panel open). */}
      {!prompt && (
        <div
          className="fixed bottom-4 right-4 z-[60] flex flex-col items-end gap-2"
          data-testid="outstanding-outcomes-indicator"
        >
          {showOutstandingList && (
            <Card className="border border-base-300 shadow-2xl w-[min(420px,92vw)] max-h-[70vh] overflow-y-auto">
              <CardBody className="p-3 gap-2">
                <div className="flex items-center justify-between">
                  <h4 className="font-semibold text-sm">Outstanding outcomes</h4>
                  <Button
                    variant="ghost"
                    size="xs"
                    onClick={() => setShowOutstandingList(false)}
                  >
                    Close
                  </Button>
                </div>
                {outstandingLoading && outstanding.length === 0 ? (
                  <LoadingBlock message="Loading…" />
                ) : outstanding.length === 0 ? (
                  <p className="text-sm text-base-content/60">No outstanding outcomes.</p>
                ) : (
                  <ul className="space-y-2">
                    {outstanding.map((item) => (
                      <li
                        key={item.call_id}
                        className="flex items-center justify-between gap-2 rounded-lg bg-base-200/60 p-2"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium truncate">{item.contact_name}</p>
                          <p className="text-xs text-base-content/60 truncate">
                            {item.contact_phone || 'Unknown number'} ·{' '}
                            {item.contact_type || 'unknown'} ·{' '}
                            {new Date(item.created_at).toLocaleString()}
                          </p>
                        </div>
                        <Button
                          size="xs"
                          variant="primary"
                          onClick={() => openOutstandingItem(item)}
                          data-testid={`open-outstanding-${item.call_id}`}
                        >
                          Record
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </CardBody>
            </Card>
          )}
          <Button
            variant={outstanding.length > 0 ? 'warning' : 'ghost'}
            size="sm"
            className="shadow-lg"
            onClick={() => {
              setShowOutstandingList(!showOutstandingList);
              if (!showOutstandingList) void host.refreshOutstanding();
            }}
            data-testid="outstanding-outcomes-btn"
          >
            <span>Outcomes pending</span>
            {outstanding.length > 0 && (
              <Badge variant="error" size="sm" className="ml-1">
                {outstanding.length}
              </Badge>
            )}
          </Button>
        </div>
      )}
    </>
  );
}
