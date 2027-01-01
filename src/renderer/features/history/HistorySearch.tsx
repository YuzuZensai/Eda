import { t } from "@shared/i18n";
import {
  HISTORY_SEARCH_FIELDS,
  isHistorySearchField,
  isContentFilter,
  canAddHistoryField,
  MAX_HISTORY_FILTERS,
  type HistoryFilter,
  type HistorySearchOptions,
  type HistoryPageRequest,
} from "@shared/repository/repository-read";
import { useRef, useState } from "react";
import { CloseIcon, PlusIcon, SearchIcon } from "../../components/ui/icons";
import {
  Button,
  Checkbox,
  Dialog,
  IconButton,
  Input,
  ListItemButton,
  Select,
  TextButton,
  StateMessage,
} from "../../components/ui/index";
import { useRepositoryRead } from "../../repository/hooks/useRepositoryRead";
import { useRepositoryStore } from "../../stores/repository-store";

const PAGE_SIZE = 50;
const initialFilter: HistoryFilter & { id: number } = { id: 0, field: "message", text: "" };

export function HistorySearch({
  repositoryId,
  onClose,
  file,
  onChooseMessage,
}: {
  repositoryId: string;
  onClose: () => void;
  file?: { oid: string; path: string };
  onChooseMessage?: (message: string) => void;
}) {
  const [request, setRequest] = useState<HistoryPageRequest | null>(() => {
    if (file)
      return {
        repositoryId,
        refs: [file.oid],
        limit: PAGE_SIZE,
        search: { filters: [{ field: "path", text: file.path }] },
      };
    return onChooseMessage ? { repositoryId, limit: PAGE_SIZE } : null;
  });

  const { value, error, retry } = useRepositoryRead(window.eda.repository.history, request);
  const nextOffset = value?.nextOffset;
  const title = t(
    onChooseMessage
      ? "commitBox.reuseMessage"
      : file
        ? "historySearch.timeline"
        : "historySearch.title",
  );
  return (
    <Dialog
      title={title}
      size="xl"
      description={
        file?.path ?? t(onChooseMessage ? "commitBox.replaceDraft" : "historySearch.scope")
      }
      onClose={onClose}
    >
      {!file && (
        <SearchForm
          onEdit={() => setRequest(null)}
          onSearch={(search) => setRequest({ repositoryId, limit: PAGE_SIZE, search })}
          onReset={() => setRequest(onChooseMessage ? { repositoryId, limit: PAGE_SIZE } : null)}
        />
      )}

      {error && (
        <StateMessage
          tone="error"
          title={error}
          action={<TextButton onClick={retry}>{t("common.retry")}</TextButton>}
        />
      )}
      {request && !error && !value && <StateMessage tone="loading" title={title} />}
      {value && !value.commits.length && <StateMessage title={t("historySearch.noMatches")} />}

      {request && value && (value.commits.length > 0 || !!request.offset) && (
        <div className="mt-4 border-t border-border-subtle pt-3">
          <div className="mb-2 flex items-center justify-between gap-3 text-xs text-text-secondary">
            <span role="status">
              {value.commits.length > 0 &&
                t("historySearch.range", {
                  first: (request.offset ?? 0) + 1,
                  last: (request.offset ?? 0) + value.commits.length,
                })}
            </span>
            <div className="flex gap-3">
              {!!request.offset && (
                <TextButton
                  onClick={() =>
                    setRequest({
                      ...request,
                      offset: Math.max(0, (request.offset ?? 0) - PAGE_SIZE),
                    })
                  }
                >
                  {t("common.back")}
                </TextButton>
              )}
              {nextOffset != null && (
                <TextButton onClick={() => setRequest({ ...request, offset: nextOffset })}>
                  {t("common.next")}
                </TextButton>
              )}
            </div>
          </div>

          <div className="max-h-[42vh] overflow-y-auto">
            {value.commits.map((commit) => {
              const message = commit.body ? commit.subject + "\n\n" + commit.body : commit.subject;
              return (
                <ListItemButton
                  key={commit.oid}
                  title={message}
                  onClick={() => {
                    if (onChooseMessage) onChooseMessage(message);
                    else void useRepositoryStore.getState().jumpToCommit(commit.oid);
                    onClose();
                  }}
                >
                  <span className="mono shrink-0 text-xs text-text-tertiary">
                    {commit.oid.slice(0, 8)}
                  </span>
                  <span className="min-w-0 flex-1 truncate">
                    <span>{commit.subject}</span>
                    {commit.body && <span className="ml-2 text-text-secondary">{commit.body}</span>}
                  </span>
                  <span className="max-w-1/4 truncate text-xs text-text-secondary">
                    {commit.author.name}
                  </span>
                </ListItemButton>
              );
            })}
          </div>
        </div>
      )}
    </Dialog>
  );
}

function SearchForm({
  onEdit,
  onSearch,
  onReset,
}: {
  onEdit: () => void;
  onSearch: (search: HistorySearchOptions) => void;
  onReset: () => void;
}) {
  const [rows, setRows] = useState([initialFilter]);
  const nextId = useRef(1);
  const [ignoreCase, setIgnoreCase] = useState(true);
  const [wholeWords, setWholeWords] = useState(false);
  const [matchAll, setMatchAll] = useState(true);
  const messages = rows.filter((row) => row.field === "message").length;
  const content = rows.find(isContentFilter);
  const hasText = !!content || messages > 0 || rows.some((row) => row.field === "author");
  const update = (id: number, change: Partial<HistoryFilter>) => {
    setRows(rows.map((row) => (row.id === id ? { ...row, ...change } : row)));
    onEdit();
  };

  return (
    <form
      className="@container space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        const filters = rows.map(({ field, text }) => ({ field, text: text.trim() }));
        if (filters.every(({ text }) => text))
          onSearch({ filters, ignoreCase, wholeWords, matchAll });
      }}
    >
      <div className="space-y-2">
        {rows.map(({ id, field, text }, index) => {
          const others = rows.filter((row) => row.id !== id);
          const date = field === "since" || field === "until";
          const hint =
            field === "path" ||
            field === "ref" ||
            field === "sha" ||
            field === "changes" ||
            field === "everywhere"
              ? t(`historySearch.${field}Hint`)
              : t("historySearch.placeholder");

          return (
            <div key={id} className="flex items-center gap-2">
              <div className="grid min-w-0 flex-1 gap-2 @md:grid-cols-[12rem_minmax(0,1fr)]">
                <Select
                  className="w-full"
                  aria-label={t("historySearch.field", { index: index + 1 })}
                  value={field}
                  onValueChange={(next) => {
                    if (!isHistorySearchField(next)) return;
                    const clear = date || next === "since" || next === "until";
                    update(id, { field: next, text: clear ? "" : text });
                  }}
                >
                  {HISTORY_SEARCH_FIELDS.filter((item) => canAddHistoryField(item, others)).map(
                    (item) => (
                      <option key={item} value={item}>
                        {t(`historySearch.${item}`)}
                      </option>
                    ),
                  )}
                </Select>
                <Input
                  autoFocus
                  required
                  aria-label={t(`historySearch.${field}`)}
                  type={date ? "date" : "text"}
                  min={
                    field === "until" ? rows.find((row) => row.field === "since")?.text : undefined
                  }
                  max={
                    field === "since" ? rows.find((row) => row.field === "until")?.text : undefined
                  }
                  maxLength={field === "path" ? 4096 : 512}
                  placeholder={hint}
                  value={text}
                  onChange={(event) => update(id, { text: event.target.value })}
                />
              </div>
              {rows.length > 1 && (
                <IconButton
                  icon={<CloseIcon size={15} />}
                  aria-label={t("historySearch.remove", { index: index + 1 })}
                  onClick={() => {
                    setRows(others);
                    onEdit();
                  }}
                />
              )}
            </div>
          );
        })}
      </div>

      {content && (
        <p className="text-xs leading-relaxed text-text-secondary">
          {t(
            content.field === "everywhere"
              ? "historySearch.everywhereHelp"
              : "historySearch.changesHelp",
          )}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button
          size="sm"
          variant="ghost"
          disabled={rows.length >= MAX_HISTORY_FILTERS}
          icon={<PlusIcon size={14} />}
          onClick={() => {
            setRows([...rows, { ...initialFilter, id: nextId.current++ }]);
            onEdit();
          }}
        >
          {t("historySearch.add")}
        </Button>
        {messages > 1 && (
          <Select
            compact
            aria-label={t("historySearch.combine")}
            value={matchAll ? "all" : "any"}
            onValueChange={(value) => {
              setMatchAll(value === "all");
              onEdit();
            }}
          >
            <option value="all">{t("historySearch.all")}</option>
            <option value="any">{t("historySearch.any")}</option>
          </Select>
        )}
        {hasText && (
          <>
            <Select
              compact
              aria-label={t("historySearch.match")}
              value={wholeWords ? "words" : "substring"}
              onValueChange={(value) => {
                setWholeWords(value === "words");
                onEdit();
              }}
            >
              <option value="substring">{t("historySearch.substring")}</option>
              <option value="words">{t("historySearch.wholeWords")}</option>
            </Select>
            <Checkbox
              checked={ignoreCase}
              onChange={(event) => {
                setIgnoreCase(event.target.checked);
                onEdit();
              }}
            >
              {t("historySearch.ignoreCase")}
            </Checkbox>
          </>
        )}
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-border-subtle pt-3">
        <Button
          variant="ghost"
          onClick={() => {
            setRows([initialFilter]);
            setIgnoreCase(true);
            setWholeWords(false);
            setMatchAll(true);
            onReset();
          }}
        >
          {t("common.reset")}
        </Button>
        <Button
          variant="primary"
          type="submit"
          icon={<SearchIcon size={15} />}
          disabled={rows.some((row) => !row.text.trim())}
        >
          {t("historySearch.run")}
        </Button>
      </div>
    </form>
  );
}
