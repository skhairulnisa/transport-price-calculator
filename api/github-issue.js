/**
 * Vercel Serverless Function: /api/github-issue
 * - GET: lists recent GitHub issues from skhairulnisa/transport-price-calculator
 * - POST: creates a new GitHub issue directly when GITHUB_ISSUES_TOKEN is configured
 *         (or returns a pre-filled GitHub New Issue URL as graceful fallback).
 */

const REPO = process.env.GITHUB_REPO || 'skhairulnisa/transport-price-calculator';

const TYPE_META = {
  improvement: { label: 'enhancement', tag: 'Improvement' },
  complaint: { label: 'bug', tag: 'Complaint / Bug' },
  pricing: { label: 'pricing', tag: 'Pricing Request' },
  other: { label: 'feedback', tag: 'General Feedback' },
};

function buildIssuePayload(body) {
  const typeKey = TYPE_META[body.type] ? body.type : 'improvement';
  const meta = TYPE_META[typeKey];
  const priority = ['Low', 'Medium', 'High'].includes(body.priority)
    ? body.priority
    : 'Medium';

  const rawTitle = String(body.title || '').trim().slice(0, 160);
  const rawDesc = String(body.description || '').trim().slice(0, 4000);
  const reporterName = String(body.reporterName || 'Anonymous').trim().slice(0, 100);
  const reporterContact = String(body.reporterContact || 'Not provided').trim().slice(0, 120);
  const pageUrl = String(body.pageUrl || '').trim().slice(0, 300);

  // Accept up to 4 verified HTTPS screenshot URLs
  const screenshotUrls = Array.isArray(body.screenshotUrls)
    ? body.screenshotUrls
        .map((u) => String(u || '').trim())
        .filter((u) => /^https:\/\/[a-z0-9.-]+\//i.test(u))
        .slice(0, 4)
    : [];

  const screenshotsSection =
    screenshotUrls.length > 0
      ? [
          '',
          '### Screenshots / Photos',
          ...screenshotUrls.map((url, idx) => `![Screenshot ${idx + 1}](${url})`),
        ]
      : [];

  const issueTitle = `[${meta.tag}] ${rawTitle}`;
  const issueBody = [
    `### ${meta.tag}`,
    '',
    rawDesc,
    ...screenshotsSection,
    '',
    '---',
    `**Priority:** ${priority}`,
    `**Submitted by:** ${reporterName}`,
    `**Contact / Email:** ${reporterContact}`,
    pageUrl ? `**Submitted from:** ${pageUrl}` : null,
    `**Submitted at:** ${new Date().toISOString()}`,
  ]
    .filter((line) => line !== null)
    .join('\n');

  const prefillParams = new URLSearchParams({
    title: issueTitle,
    body: issueBody,
    labels: meta.label,
  });
  const prefillUrl = `https://github.com/${REPO}/issues/new?${prefillParams.toString()}`;

  return {
    rawTitle,
    rawDesc,
    issueTitle,
    issueBody,
    label: meta.label,
    prefillUrl,
  };
}

export async function GET() {
  const token = process.env.GITHUB_ISSUES_TOKEN || '';
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'ColdTruck-Express-Feedback-App',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  try {
    const res = await fetch(
      `https://api.github.com/repos/${REPO}/issues?state=all&per_page=15`,
      { headers }
    );
    if (!res.ok) {
      return Response.json(
        {
          repo: REPO,
          directApiEnabled: Boolean(token),
          issues: [],
          error: `GitHub API returned ${res.status}`,
        },
        { status: 200 }
      );
    }

    const raw = await res.json();
    // Filter out pull requests (GitHub's /issues endpoint includes PRs)
    const issues = (Array.isArray(raw) ? raw : [])
      .filter((item) => !item.pull_request)
      .map((item) => ({
        number: item.number,
        title: item.title,
        state: item.state,
        url: item.html_url,
        createdAt: item.created_at,
        labels: (item.labels || []).map((l) => (typeof l === 'string' ? l : l.name)),
      }));

    return Response.json(
      {
        repo: REPO,
        directApiEnabled: Boolean(token),
        issues,
      },
      { status: 200 }
    );
  } catch (err) {
    return Response.json(
      {
        repo: REPO,
        directApiEnabled: Boolean(token),
        issues: [],
        error: err?.message || 'Could not reach GitHub API',
      },
      { status: 200 }
    );
  }
}

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  const built = buildIssuePayload(body || {});
  if (!built.rawTitle || !built.rawDesc) {
    return Response.json(
      { error: 'Please fill in both Subject and Description.' },
      { status: 400 }
    );
  }

  const token = process.env.GITHUB_ISSUES_TOKEN || '';
  if (!token) {
    return Response.json(
      {
        created: false,
        needsToken: true,
        repo: REPO,
        prefillUrl: built.prefillUrl,
        title: built.issueTitle,
      },
      { status: 200 }
    );
  }

  try {
    const res = await fetch(`https://api.github.com/repos/${REPO}/issues`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
        'User-Agent': 'ColdTruck-Express-Feedback-App',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      body: JSON.stringify({
        title: built.issueTitle,
        body: built.issueBody,
        labels: [built.label],
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      return Response.json(
        {
          created: false,
          error: data?.message || `GitHub returned ${res.status}`,
          prefillUrl: built.prefillUrl,
        },
        { status: 502 }
      );
    }

    return Response.json(
      {
        created: true,
        repo: REPO,
        number: data.number,
        url: data.html_url,
        title: data.title,
        state: data.state,
      },
      { status: 201 }
    );
  } catch (err) {
    return Response.json(
      {
        created: false,
        error: err?.message || 'Failed to create GitHub issue',
        prefillUrl: built.prefillUrl,
      },
      { status: 502 }
    );
  }
}
