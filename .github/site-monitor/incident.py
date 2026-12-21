"""Reconcile one public incident using the current report, independent of cache."""
import json
import os
from pathlib import Path
import subprocess

MARKER = '<!-- sabnock-monitor-v1 -->'
TITLE = 'Sabnock Works – Website- oder Zertifikatswarnung'


def api(method, path, **fields):
    cmd = ['gh', 'api', '--method', method, 'repos/' + os.environ['GITHUB_REPOSITORY'] + path]
    if fields:
        cmd += ['--input', '-']
    return json.loads(subprocess.check_output(cmd, input=json.dumps(fields).encode() if fields else None))


def reconcile(report, run_url):
    issues = api('GET', '/issues?state=open&creator=github-actions%5Bbot%5D&per_page=100')
    current = next((i for i in issues if 'pull_request' not in i
                    and i['user']['login'] == 'github-actions[bot]'
                    and (i.get('body') or '').startswith(MARKER)), None)
    if not report['issues'] and not current:
        return
    log = f"\n\n[Prüflauf vom {report['checked']}]({run_url})"
    if not report['issues']:
        api('PATCH', f"/issues/{current['number']}", state='closed', state_reason='completed',
            body=current['body'] + f"\n\n**Entwarnung** · Alle {report['targets']} Prüfungen erfolgreich." + log)
        return
    # Indent as Markdown code so error strings cannot create links or mentions.
    lines = ['    ' + ' '.join(f'{url}  {error}'.split())
             for url, error in sorted(report['issues'].items())]
    body = MARKER + '\nMindestens eine Prüfung meldet ein Problem.\n\n' + '\n'.join(lines)
    if not current:
        api('POST', '/issues', title=TITLE, body=body + log)
    elif current['body'].split('\n\n[Prüflauf vom ')[0] != body:
        api('PATCH', f"/issues/{current['number']}", body=body + log)


if __name__ == '__main__':
    report = json.loads((Path(os.environ['RUNNER_TEMP']) / 'site-report.json').read_text('utf8'))
    reconcile(report, f"https://github.com/{os.environ['GITHUB_REPOSITORY']}/actions/runs/{os.environ['GITHUB_RUN_ID']}")
