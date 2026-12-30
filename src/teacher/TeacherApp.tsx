import { useMemo, useRef, useState } from 'react';
import {
  aggregateReports,
  buildClassCsv,
  GRADE_OPTIONS,
  parseStudentReportJson,
  reportPrimaryIssue,
  type StudentReport,
} from '../shared/studentReport';
import { buildTeachingBrief } from '../shared/teachingBrief';
import { downloadTextFile, fileStamp } from '../utils/download';

function reportKey(report: StudentReport): string {
  return `${report.student.classCode}|${report.student.name}|${report.exportedAt}`;
}

function sortReports(reports: StudentReport[]): StudentReport[] {
  return [...reports].sort((a, b) => {
    const byClass = (a.student.classCode || 'zzz').localeCompare(b.student.classCode || 'zzz', 'zh-CN');
    if (byClass !== 0) return byClass;
    return a.student.name.localeCompare(b.student.name, 'zh-CN');
  });
}

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('zh-CN', { hour12: false });
}

function resultBadge(report: StudentReport) {
  if (report.run.goalAchieved) return { icon: '✅', text: '达成目标', cls: 'text-emerald-300 bg-emerald-500/10 border-emerald-500/30' };
  if (report.run.endReason === 'in_progress') return { icon: '⏳', text: '进行中', cls: 'text-slate-300 bg-slate-500/10 border-slate-500/30' };
  return { icon: '❌', text: report.run.endReasonLabel, cls: 'text-rose-300 bg-rose-500/10 border-rose-500/30' };
}

export const TeacherApp = () => {
  const [reports, setReports] = useState<StudentReport[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [importNote, setImportNote] = useState('');
  const [query, setQuery] = useState('');
  const [resultFilter, setResultFilter] = useState<'all' | 'passed' | 'failed'>('all');
  const [dragOver, setDragOver] = useState(false);
  const [briefMsg, setBriefMsg] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const importFiles = async (files: File[]) => {
    if (files.length === 0) return;
    const next = [...reports];
    const existingKeys = new Set(next.map(reportKey));
    const nextErrors: string[] = [];
    let added = 0;
    let duplicates = 0;

    for (const file of files) {
      if (file.size > 1_000_000) {
        nextErrors.push(`${file.name}：文件超过 1 MB，已跳过`);
        continue;
      }
      try {
        const text = await file.text();
        const parsed = parseStudentReportJson(text);
        if (!parsed.ok) {
          nextErrors.push(`${file.name}：${parsed.error}`);
          continue;
        }
        const key = reportKey(parsed.report);
        if (existingKeys.has(key)) {
          duplicates += 1;
          continue;
        }
        existingKeys.add(key);
        next.push(parsed.report);
        added += 1;
      } catch {
        nextErrors.push(`${file.name}：读取文件失败`);
      }
    }

    setReports(next);
    setErrors(nextErrors);
    setImportNote(
      `已导入 ${added} 份成绩单${duplicates > 0 ? `，跳过重复 ${duplicates} 份` : ''}${nextErrors.length > 0 ? `，${nextErrors.length} 个文件有误` : ''}`,
    );
  };

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    return sortReports(
      reports.filter((report) => {
        if (resultFilter === 'passed' && !report.run.goalAchieved) return false;
        if (resultFilter === 'failed' && report.run.goalAchieved) return false;
        if (!keyword) return true;
        return (
          report.student.name.toLowerCase().includes(keyword) ||
          report.student.classCode.toLowerCase().includes(keyword) ||
          report.run.identityName.toLowerCase().includes(keyword) ||
          report.run.regionName.toLowerCase().includes(keyword)
        );
      }),
    );
  }, [reports, query, resultFilter]);

  const aggregate = useMemo(() => aggregateReports(reports), [reports]);
  const teachingBrief = useMemo(() => buildTeachingBrief(reports), [reports]);

  const handleCopyBrief = async () => {
    try {
      await navigator.clipboard.writeText(teachingBrief.text);
      setBriefMsg('已复制讲评提纲，可直接粘贴到教案或聊天窗口。');
    } catch {
      setBriefMsg('复制失败：请点「下载讲评提纲」保存为 .md 文件。');
    }
  };

  const handleDownloadBrief = () => {
    const ok = downloadTextFile(
      `tokshop-teaching-brief-${fileStamp()}.md`,
      teachingBrief.text,
      'text/markdown;charset=utf-8',
    );
    setBriefMsg(ok ? '已下载讲评提纲（.md）' : '导出失败：当前环境不支持下载');
  };

  const handleExportCsv = () => {
    const ok = downloadTextFile(
      `tokshop-class-report-${fileStamp()}.csv`,
      buildClassCsv(sortReports(reports)),
      'text/csv;charset=utf-8',
    );
    setImportNote(ok ? '已导出班级 CSV（可用 Excel 打开）' : '导出失败：当前环境不支持下载');
  };

  return (
    <div className="min-h-screen max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-10">
      <header className="flex flex-wrap items-start justify-between gap-4 mb-8">
        <div>
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-teal-300/30 bg-teal-400/10 text-lg font-black text-teal-200">
              TS
            </span>
            <div>
              <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-50">
                教师汇总 <span className="text-teal-300">· 本地版</span>
              </h1>
              <p className="mt-1 text-xs sm:text-sm text-slate-400">
                收集学生导出的成绩单 JSON，离线汇总班级结果；文件只在本页内存中处理，不上传服务器。
              </p>
            </div>
          </div>
        </div>
        <a
          href="./"
          className="rounded-xl border border-slate-600 px-4 py-2 text-sm text-slate-300 hover:border-teal-400 hover:text-teal-200 transition-colors"
        >
          ← 返回游戏
        </a>
      </header>

      <section className="grid gap-4 lg:grid-cols-[1.5fr_1fr] mb-6">
        <div
          className={`rounded-2xl border-2 border-dashed p-5 transition-colors ${
            dragOver ? 'border-teal-400 bg-teal-400/10' : 'border-slate-600/70 bg-slate-900/45'
          }`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            void importFiles(Array.from(e.dataTransfer.files));
          }}
        >
          <p className="text-sm font-semibold text-slate-100">1. 导入学生成绩单</p>
          <p className="mt-1 text-xs leading-relaxed text-slate-400">
            学生在结算页点「导出成绩单」得到 JSON。把 1 个或多个 JSON 拖到这里，或者点击选择文件。
            无需解压、无需登录。
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <input
              ref={inputRef}
              type="file"
              accept=".json,application/json"
              multiple
              className="hidden"
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                e.target.value = '';
                void importFiles(files);
              }}
            />
            <button
              onClick={() => inputRef.current?.click()}
              className="rounded-xl bg-teal-500 hover:bg-teal-400 px-4 py-2 text-sm font-semibold text-slate-950 transition-colors cursor-pointer"
            >
              选择成绩单 JSON
            </button>
            <button
              onClick={handleExportCsv}
              disabled={reports.length === 0}
              className="rounded-xl border border-slate-600 px-4 py-2 text-sm text-slate-200 hover:border-teal-400 hover:text-teal-200 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              导出班级 CSV
            </button>
            <button
              onClick={() => {
                setReports([]);
                setErrors([]);
                setImportNote('');
                setQuery('');
                setResultFilter('all');
                setBriefMsg('');
              }}
              disabled={reports.length === 0}
              className="rounded-xl border border-slate-700 px-4 py-2 text-sm text-slate-400 hover:border-rose-400 hover:text-rose-300 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              清空
            </button>
          </div>
          {importNote && <p className="mt-3 text-xs text-teal-200">{importNote}</p>}
          {errors.length > 0 && (
            <ul className="mt-3 space-y-1 rounded-xl border border-rose-500/30 bg-rose-500/5 p-3 text-xs text-rose-200">
              {errors.slice(0, 8).map((error) => (
                <li key={error}>• {error}</li>
              ))}
              {errors.length > 8 && <li>…另有 {errors.length - 8} 个文件有误</li>}
            </ul>
          )}
        </div>

        <div className="rounded-2xl border border-slate-700/60 bg-slate-900/45 p-5">
          <p className="text-sm font-semibold text-slate-100">2. 怎么用</p>
          <ol className="mt-2 space-y-1.5 text-xs leading-relaxed text-slate-400 list-decimal list-inside">
            <li>学生完成一局后，在结算页点「导出成绩单」，可填昵称/班级码。</li>
            <li>老师把学生交来的 JSON 拖到左侧；同名同时间的重复文件会自动跳过。</li>
            <li>用下方统计、课堂讲评提纲和明细表讲评共性问题；需要登分时导出 CSV。</li>
          </ol>
          <p className="mt-3 rounded-lg bg-black/25 px-3 py-2 text-[11px] leading-relaxed text-slate-500">
            隐私说明：本页不联网、不保存到浏览器存储；关闭或刷新页面后数据清空。
            成绩单不包含账号、手机号、设备信息或完整存档。
          </p>
        </div>
      </section>

      {reports.length > 0 && (
        <section className="mb-6 space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <StatCard label="已导入成绩单" value={`${aggregate.count} 份`} />
            <StatCard
              label="通关率"
              value={aggregate.count > 0 ? `${Math.round(aggregate.passRate * 100)}%` : '—'}
              hint={`${aggregate.passedCount} / ${aggregate.count} 人达成目标`}
              tone={aggregate.passRate >= 0.6 ? 'good' : 'warn'}
            />
            <StatCard label="平均净资产" value={`$${Math.round(aggregate.avgNetWorth).toLocaleString()}`} />
            <StatCard label="平均经营天数" value={`${aggregate.avgDay.toFixed(1)} 天`} />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-700/60 bg-slate-900/45 p-4">
              <p className="text-xs font-semibold text-slate-400 mb-3">评级分布</p>
              <div className="flex flex-wrap gap-2">
                {GRADE_OPTIONS.map((grade) => (
                  <span
                    key={grade}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-mono ${
                      aggregate.gradeCounts[grade]
                        ? 'border-teal-400/40 bg-teal-400/10 text-teal-200'
                        : 'border-slate-700 text-slate-600'
                    }`}
                  >
                    {grade} · {aggregate.gradeCounts[grade] ?? 0}
                  </span>
                ))}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-700/60 bg-slate-900/45 p-4">
              <p className="text-xs font-semibold text-slate-400 mb-2">最常见的问题（可用于课堂讲评）</p>
              {aggregate.commonIssues.length === 0 ? (
                <p className="text-xs text-emerald-300">目前没有学生触发归因问题规则。</p>
              ) : (
                <ul className="space-y-1.5">
                  {aggregate.commonIssues.map((issue) => (
                    <li key={issue.id} className="flex items-start gap-2 text-xs text-slate-300">
                      <span className="text-amber-300 font-mono shrink-0">{issue.count} 人</span>
                      <span>{issue.symptom}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-amber-400/25 bg-amber-400/[0.04] p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-amber-200">🧑‍🏫 课堂讲评提纲</p>
                <p className="mt-1 text-[11px] text-slate-500">按导入的成绩单现算，不含学生姓名；可复制或下载为 .md。</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => void handleCopyBrief()}
                  className="rounded-xl bg-amber-500 hover:bg-amber-400 px-3 py-1.5 text-xs font-semibold text-slate-950 transition-colors cursor-pointer"
                >
                  复制讲评提纲
                </button>
                <button
                  onClick={handleDownloadBrief}
                  className="rounded-xl border border-slate-600 px-3 py-1.5 text-xs text-slate-200 hover:border-amber-300 hover:text-amber-200 transition-colors cursor-pointer"
                >
                  下载 .md
                </button>
              </div>
            </div>
            {briefMsg && <p className="mt-2 text-[11px] text-amber-200">{briefMsg}</p>}
            <p className="mt-3 text-xs leading-relaxed text-slate-300">{teachingBrief.overview}</p>
            {teachingBrief.topics.length > 0 ? (
              <div className="mt-3 grid gap-2 md:grid-cols-3">
                {teachingBrief.topics.map((topic, index) => (
                  <div key={topic.id} className="rounded-xl border border-slate-700/60 bg-slate-900/45 p-3">
                    <p className="text-xs font-semibold text-slate-100">
                      {index + 1}. {topic.symptom}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">
                      {topic.count} 人 · {Math.round(topic.share * 100)}%
                      {topic.severity === 'critical' ? ' · 关键问题' : ''}
                    </p>
                    {topic.sampleRoot && (
                      <p className="mt-2 text-[11px] leading-relaxed text-rose-200/90">根因：{topic.sampleRoot}</p>
                    )}
                    <p className="mt-2 text-[11px] leading-relaxed text-amber-200">
                      课堂提问：{topic.boardPrompt}
                    </p>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-slate-300">
                      课堂练习：{topic.classAction}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-3 text-xs text-emerald-300">
                没有学生触发归因问题规则，建议把课堂重点放在优秀案例分享与下一条主线。
              </p>
            )}
            {teachingBrief.closing && (
              <p className="mt-3 rounded-lg bg-black/20 px-3 py-2 text-[11px] leading-relaxed text-slate-300">
                📌 下一步：{teachingBrief.closing}
              </p>
            )}
          </div>
        </section>
      )}

      {reports.length > 0 && (
        <section className="rounded-2xl border border-slate-700/60 bg-slate-900/45 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 p-4 border-b border-slate-700/60">
            <p className="text-sm font-semibold text-slate-100">
              学生明细 <span className="text-slate-500 font-normal">（显示 {filtered.length} / {reports.length}）</span>
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索姓名 / 班级 / 区域"
                className="w-48"
              />
              <select
                value={resultFilter}
                onChange={(e) => setResultFilter(e.target.value as 'all' | 'passed' | 'failed')}
                aria-label="按结果筛选"
              >
                <option value="all">全部结果</option>
                <option value="passed">已通关</option>
                <option value="failed">未通关</option>
              </select>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="teacher-table w-full min-w-[1050px] text-xs">
              <thead className="text-slate-400 bg-slate-950/40">
                <tr>
                  <th className="text-left px-4 py-3">学生 / 班级</th>
                  <th className="text-left px-3 py-3">结果</th>
                  <th className="text-left px-3 py-3">评级</th>
                  <th className="text-left px-3 py-3">天数</th>
                  <th className="text-left px-3 py-3">净资产</th>
                  <th className="text-left px-3 py-3">等级</th>
                  <th className="text-left px-3 py-3">配置</th>
                  <th className="text-left px-3 py-3">主要问题</th>
                  <th className="text-left px-3 py-3">导出时间</th>
                  <th className="text-right px-4 py-3">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 text-slate-300">
                {filtered.map((report) => {
                  const badge = resultBadge(report);
                  const issue = reportPrimaryIssue(report);
                  return (
                    <tr key={reportKey(report)}>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-100">{report.student.name}</p>
                        <p className="mt-0.5 text-[11px] text-slate-500">{report.student.classCode || '未填写班级'}</p>
                      </td>
                      <td className="px-3 py-3">
                        <span className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] whitespace-nowrap ${badge.cls}`}>
                          {badge.icon} {badge.text}
                        </span>
                        {report.run.headline && (
                          <p className="mt-1 max-w-[180px] text-[11px] leading-relaxed text-slate-500 line-clamp-2">
                            {report.run.headline}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-3 font-mono text-slate-100">
                        {report.run.grade ?? '—'}
                        <p className="text-[11px] font-sans text-slate-500">{report.run.gradeLabel ?? ''}</p>
                      </td>
                      <td className="px-3 py-3 font-mono whitespace-nowrap">
                        {report.run.day}
                        <span className="text-slate-500"> / {report.run.goalDay || '—'}</span>
                      </td>
                      <td className="px-3 py-3 font-mono whitespace-nowrap">
                        ${Math.round(report.run.netWorth).toLocaleString()}
                        <p className="text-[11px] text-slate-500">目标 ${Math.round(report.run.targetNetWorth).toLocaleString()}</p>
                      </td>
                      <td className="px-3 py-3 font-mono whitespace-nowrap">
                        Lv.{report.run.shopLevel}
                        <span className="text-slate-500"> / {report.run.targetShopLevel || '—'}</span>
                      </td>
                      <td className="px-3 py-3">
                        <p className="text-slate-300">{report.run.identityName || '—'}</p>
                        <p className="text-[11px] text-slate-500">
                          {report.run.regionName} · {report.run.difficultyName}
                        </p>
                      </td>
                      <td className="px-3 py-3 max-w-[230px]">
                        {issue ? (
                          <span title={[issue.direct, issue.root, issue.evidence].filter(Boolean).join('\n')}>
                            <span className={issue.severity === 'critical' ? 'text-rose-300' : 'text-amber-300'}>
                              {issue.severity === 'critical' ? '🚨' : '⚠️'} {issue.symptom}
                            </span>
                          </span>
                        ) : (
                          <span className="text-emerald-300">无明显问题</span>
                        )}
                        {report.run.keyChoices && (
                          <p className="mt-1 text-[11px] text-slate-500 line-clamp-2">抉择：{report.run.keyChoices}</p>
                        )}
                      </td>
                      <td className="px-3 py-3 text-[11px] text-slate-500 whitespace-nowrap">{formatDate(report.exportedAt)}</td>
                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={() => setReports((prev) => prev.filter((r) => reportKey(r) !== reportKey(report)))}
                          className="text-slate-500 hover:text-rose-300 transition-colors cursor-pointer"
                          aria-label={`移除 ${report.student.name}`}
                        >
                          移除
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={10} className="px-4 py-8 text-center text-slate-500">
                      没有符合当前筛选条件的成绩单
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {reports.length === 0 && (
        <p className="rounded-2xl border border-slate-800 bg-slate-900/30 px-4 py-8 text-center text-sm text-slate-500">
          还没有成绩单。先让学生在结算页导出 JSON，再回到这里导入。
        </p>
      )}

      <footer className="mt-8 text-center text-[11px] text-slate-600">
        TokShop Simulator · 教师汇总本地版 · 数据不离开本机浏览器
      </footer>
    </div>
  );
};

const StatCard = ({
  label,
  value,
  hint,
  tone = 'neutral',
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: 'neutral' | 'good' | 'warn';
}) => (
  <div className="rounded-2xl border border-slate-700/60 bg-slate-900/45 p-4">
    <p className="text-[11px] text-slate-500">{label}</p>
    <p
      className={`mt-1 text-xl font-bold font-mono tabular-nums ${
        tone === 'good' ? 'text-emerald-300' : tone === 'warn' ? 'text-amber-300' : 'text-slate-100'
      }`}
    >
      {value}
    </p>
    {hint && <p className="mt-1 text-[11px] text-slate-500">{hint}</p>}
  </div>
);
