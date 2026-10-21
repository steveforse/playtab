#!/usr/bin/env ruby
# frozen_string_literal: true

# Summarizes a directory of evaluate_pdf_pairs.rb results against its manifest.
# Pairs with a truth file give totals, the worst files and the slowest files;
# survey manifests (no truth) give import counts only. Plain Ruby, runs on the host.
#
# Usage: ruby script/summarize_pdf_pairs.rb --manifest PATH --results DIR [--worst 10] [--slowest 10]

require "json"
require "optparse"
require "pathname"

options = { manifest: nil, results: nil, worst: 10, slowest: 10 }
OptionParser.new do |opts|
  opts.banner = "Usage: ruby script/summarize_pdf_pairs.rb --manifest PATH --results DIR"
  opts.on("--manifest PATH") { |v| options[:manifest] = Pathname(v) }
  opts.on("--results DIR") { |v| options[:results] = Pathname(v) }
  opts.on("--worst N", Integer) { |v| options[:worst] = v }
  opts.on("--slowest N", Integer) { |v| options[:slowest] = v }
end.parse!
abort "missing --manifest or --results" unless options[:manifest] && options[:results]

manifest = JSON.parse(options[:manifest].read)
rows = manifest.map do |entry|
  file = options[:results].join("#{entry['id']}.json")
  row = file.file? ? JSON.parse(file.read) : { "status" => "missing" }
  row["title"] ||= entry["title"]
  row["truth_format"] ||= entry["truth_format"]
  row["id"] = entry["id"]
  row
end

def ratio(part, whole)
  whole.to_i.zero? ? nil : (100.0 * part / whole).round(1)
end

def median(values)
  return nil if values.empty?

  sorted = values.sort
  mid = sorted.size / 2
  sorted.size.odd? ? sorted[mid] : ((sorted[mid - 1] + sorted[mid]) / 2.0).round(2)
end

# Error messages with numbers folded, so the same failure groups together.
def error_key(row)
  message = row["error"] || row["status"]
  message.to_s.gsub(/\d+/, "N")[0, 110]
end

def fault(row)
  diff = row["measures_pdf"] - row["measures_truth"]
  return "measure count #{row['measures_truth']} truth vs #{row['measures_pdf']} pdf" if diff.abs.positive? && row["offset_wide"].zero?

  missing = row["missing_by_string"].values.sum
  extra = row["extra_by_string"].values.sum
  worst_string = row["missing_by_string"].max_by { |_, count| count }&.first
  "missed #{missing}, extra #{extra} (most missed on string #{worst_string}), offset #{row['offset']}"
end

def print_table(title, table)
  puts "\n#{title}"
  table.each { |line| puts "  #{line}" }
end

counts = rows.group_by { |row| row["status"] }.transform_values(&:size)
puts "== #{options[:results]} (#{rows.size} entries)"
puts "status: #{counts.sort.map { |status, n| "#{status}=#{n}" }.join(' ')}"

errors = rows.select { |row| row["status"] == "error" || row["status"] == "truth_error" }
print_table("failures by message", errors.group_by { |row| error_key(row) }.sort_by { |_, list| -list.size }.map { |key, list| "#{list.size}x #{key}" }) if errors.any?

rows.select { |row| %w[timeout crash].include?(row["status"]) }.then do |bad|
  print_table("timeouts and crashes", bad.map { |row| "#{row['id']} #{row['status']} #{row['seconds']}s" }) if bad.any?
end

by_path = rows.group_by { |row| row["path"] || "none" }
print_table("by path", by_path.map { |path, list| "#{path}: n=#{list.size} ok=#{list.count { |r| r['status'] == 'ok' || r['status'] == 'arrangement_mismatch' }}" })

by_producer = rows.group_by { |row| (row["producer"] || "none")[0, 50] }
print_table("by producer", by_producer.sort_by { |_, list| -list.size }.first(12).map do |producer, list|
  imported = list.count { |r| %w[ok arrangement_mismatch].include?(r["status"]) }
  "#{producer}: n=#{list.size} imported=#{imported}"
end)

compared = rows.select { |row| row["status"] == "ok" && row.key?("notes_truth") }
if compared.empty?
  puts "\nsurvey only: imported #{rows.count { |r| %w[ok arrangement_mismatch].include?(r['status']) }} of #{rows.size}; median seconds #{median(rows.map { |r| r['seconds'] }.compact)}"
  exit 0
end

excluded = rows.select { |row| row["status"] == "arrangement_mismatch" }
notes_t = compared.sum { |r| r["notes_truth"] }
notes_p = compared.sum { |r| r["notes_pdf"] }
matched = compared.sum { |r| r["matched"] }
timed = compared.sum { |r| r["timed"] }
measures_t = compared.sum { |r| r["measures_truth"] }
exact = compared.sum { |r| r["exact_measures"] }
puts "\ntotals over #{compared.size} compared pairs (#{excluded.size} arrangement mismatches left out)"
puts "  content recall #{ratio(matched, notes_t)}%  precision #{ratio(matched, notes_p)}%  (notes truth #{notes_t}, pdf #{notes_p}, matched #{matched})"
puts "  timing of matched notes #{ratio(timed, matched)}%  (timed #{timed})"
puts "  exact measures #{ratio(exact, measures_t)}%  (#{exact} of #{measures_t})"
puts "  time signatures match #{compared.count { |r| r['ts_match'] }}/#{compared.size}  tuning match #{compared.count { |r| r['tuning_match'] }}/#{compared.size}  same pitches any order #{compared.count { |r| r['tuning_set_match'] }}/#{compared.size}"
puts "  measure offset used: #{compared.group_by { |r| r['offset'] }.transform_values(&:size).sort.to_h}  (wider -4..4 would pick non-zero on #{compared.count { |r| r['offset_wide'] != r['offset'] }})"
puts "  recall per file: median #{median(compared.map { |r| ratio(r['matched'], r['notes_truth']) })}%"

worst = compared.sort_by { |r| [ ratio(r["matched"], r["notes_truth"]) || 0, r["id"] ] }.first(options[:worst])
print_table("worst #{options[:worst]} by content recall", worst.map do |r|
  "#{r['id']} #{r['truth_format']} #{r['path']} recall=#{ratio(r['matched'], r['notes_truth'])}% m=#{r['measures_truth']}/#{r['measures_pdf']} n=#{r['notes_truth']}/#{r['notes_pdf']} :: #{fault(r)}"
end)

slowest = rows.select { |r| r["seconds"] }.sort_by { |r| -r["seconds"] }.first(options[:slowest])
print_table("slowest #{options[:slowest]}", slowest.map { |r| "#{r['id']} #{r['status']} #{r['seconds']}s #{r['path']}" })
