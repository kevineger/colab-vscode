# Skill: colab-async-subagent

Use this skill when the user asks you to perform a task that will take a long time (> 5 minutes) or requires massive compute (e.g., fine-tuning, large-scale scraping).

Instead of executing the task synchronously and keeping the local IDE/CLI blocked, you must write an autonomous Python script and run it in the background on Colab.

## Steps

1. Generate `subagent.py` implementing the task. The script MUST write JSON lines to `/content/status.jsonl`, periodically writing status updates (e.g., via framework callbacks, chunking, or loops).
2. Upload the script to Colab using the `colab_write_file` tool.
3. Execute the script in a detached background process using the `colab_tty` tool: `nohup python /content/subagent.py > /content/subagent.log 2>&1 &`.
4. Tell the user the job has started and they can close their client.
5. If the user asks for status later, use `colab_read_file` on `/content/status.jsonl` to provide an update.
