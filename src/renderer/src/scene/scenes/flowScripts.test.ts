import { describe, expect, it } from 'vitest'
import ts from 'typescript'
import { createFlowModel } from './flowModel'

const indentation: Record<string, number[]> = {
  'pipeline.yml': [0, 0, 0, 2, 2, 2, 0],
  'pre-commit.sh': [0, 0, 0, 2, 0, 0],
  'retry.ts': [0, 0, 2, 4, 0],
  'limits.json': [0, 2, 2, 2, 0],
  'guard.sql': [0, 0, 0, 0, 0, 0],
  'schedule.cron': [0, 0, 0, 0],
  'routing.yml': [0, 0, 2, 2, 2, 2, 2, 0],
  'tests.ts': [0, 2, 2, 2, 0],
  'lease.ts': [0, 0, 2, 4, 2, 0],
  'cache.yml': [0, 2, 2, 4, 2],
  'deploy.sh': [0, 0, 0, 0, 0],
  'query.sql': [0, 0, 0, 0, 0, 0],
  'worker.toml': [0, 0, 0, 0, 0],
  'prompt.yml': [0, 0, 2, 2, 2, 0],
  'flags.json': [0, 2, 2, 2, 0],
  'headers.ts': [0, 2, 2, 2, 0],
  'budget.yml': [0, 0, 2, 2, 2, 2, 0],
  'health.sh': [0, 0, 0, 0, 0],
  'retention.sql': [0, 0, 0, 0, 0],
  'merge.ts': [0, 2, 2, 4, 0],
  'release.yml': [0, 2, 2, 2, 2],
  'index.json': [0, 2, 2, 2, 0],
  'hook.ts': [0, 2, 2, 4, 4, 2, 2, 0],
  'checks.yml': [0, 2, 2, 2, 2, 2, 0],
  'consumer.ts': [0, 2, 4, 4, 6, 2, 0],
  'transaction.sql': [0, 0, 0, 0, 0, 0],
  'backup.sh': [0, 0, 0, 0, 0],
  'filters.ts': [0, 2, 2, 2, 2, 2, 0, 0],
  'runner.yml': [0, 2, 2, 2, 2, 2, 2],
  'probe.ts': [0, 2, 2, 0, 0],
  'permissions.json': [0, 2, 2, 2, 0],
  'checkpoint.yml': [0, 2, 2, 2, 2]
}

describe('finished flow snippets', () => {
  it('types all 32 edits exactly, preserving the reviewed indentation of every line', () => {
    const model = createFlowModel(51)
    const visited = new Set<string>()
    for (let index = 0; index < model.edits.length; index++) {
      const edit = model.edit
      const expected = edit.initial.slice(0, edit.caret) + edit.text + edit.initial.slice(edit.caret)
      for (const character of edit.text) {
        const previousLength = model.editor.text.length
        model.input(character === ' ' ? 'space' : 'char')
        expect(model.editor.text.length).toBe(previousLength + 1)
      }
      const finished = model.editor.text
      expect(finished, edit.file).toBe(expected)
      expect(finished.split('\n').map(line => line.length - line.trimStart().length), edit.file)
        .toEqual(indentation[edit.file])
      if (edit.file.endsWith('.ts')) {
        const result = ts.transpileModule(finished, { fileName: edit.file, reportDiagnostics: true })
        expect(result.diagnostics, edit.file).toEqual([])
      }
      if (edit.file.endsWith('.json')) expect(() => JSON.parse(finished)).not.toThrow()
      visited.add(edit.file)
      for (let step = 0; step < 8; step++) model.step(100)
    }
    expect(visited.size).toBe(32)
    expect(visited.size).toBe(Object.keys(indentation).length)
  })
})
