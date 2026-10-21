#!/usr/bin/env ruby
# frozen_string_literal: true

# Recognizes staged PDFs with the current code and scores each against its
# ground truth: a TEF converted by Tef2.convert, or a Guitar Pro dump from
# script/gp_notes.mjs (<id>.truth.json). Entries without a truth are a survey:
# they record only whether the PDF imported, its path, size and producer.
#
# Writes <output-dir>/<id>.json per id. Run inside the Rails container, one
# process per id, by script/run_pdf_pairs.sh.
#
# Usage: bin/rails runner script/evaluate_pdf_pairs.rb --manifest PATH --ids 1,2 --output-dir DIR
#
# Comparison (both sides unexpanded, positions in quarter notes):
#   content  notes matched by measure + string + fret (multiset per measure)
#   timing   of the matched notes, those with the same start too
#   exact    measures whose notes match exactly (content and timing)
#   offset   the measure shift (-1, 0, +1) that matches best, for pickups

require "json"
require "optparse"
require "pathname"
require "stringio"
require "pdf/reader"
require "nokogiri"

$LOAD_PATH.unshift(Pathname(__dir__).join("../lib").to_s)
require "tef2"
require "tef2/pdf_recognizer"
require "tef2/pdf_musicxml_builder"
require_relative "musicxml_reader"

# Score-level data, identical on both sides. notes carry a Rational start in
# quarter notes from the start of their measure; tuning is MIDI, top line first.
Score = Struct.new(:measures, :notes, :time_signatures, :tuning, keyword_init: true)

# A printed tab note, keyed for the comparison.
TabNote = Struct.new(:measure, :string, :fret, :position, keyword_init: true)

OFFSETS = [ 0, -1, 1 ].freeze
WIDE_OFFSETS = (-4..4).to_a.freeze
CONTENT_KEY = ->(note) { [ note.string, note.fret ] }
TIMED_KEY = ->(note) { [ note.string, note.fret, note.position ] }

# Positions are compared on a 1/96 quarter grid. The PDF builder rounds some
# triplet durations by one tick of 960 per quarter, which would otherwise miss
# exact-start matches that are right to the grid.
POSITION_GRID = 96

def snap(position)
  Rational((position * POSITION_GRID).round, POSITION_GRID)
end

# Guitar Pro truth from script/gp_notes.mjs. Its starts are "ticks/960". Its
# tuning is top line first, but MusicXML staff-tuning lines (which both builders
# write, and MusicXmlReader reads in line order) run from the lowest string up.
def guitar_pro_truth(path)
  data = JSON.parse(path.read)
  Score.new(
    measures: data.fetch("measures").size,
    notes: data.fetch("notes").map do |note|
      TabNote.new(measure: note["measure"], string: note["string"], fret: note["fret"],
                  position: snap(Rational(note["start"])))
    end,
    time_signatures: data.fetch("measures").map { |measure| measure["timeSignature"] },
    tuning: data.fetch("tuning").reverse
  )
end

# Printed tab notes of a MusicXML document. A TAB staff (2) is preferred when
# present, as in compare_pdf_tef_corpus.rb. Chord members share the position
# of their first note, rests advance time, and grace notes take no time.
def musicxml_score(xml)
  doc = Nokogiri::XML(xml)
  divisions = doc.at_xpath("//divisions")&.text.to_i
  raise "MusicXML has no divisions" unless divisions.positive?

  # Tef2.convert writes TablEdit's playing order, so a repeated section appears
  # again with the same measure numbers. Keep the first pass (the printed bars).
  seen = Set.new
  measures = doc.xpath("//part/measure").select { |measure| seen.add?(measure["number"]) }
  events = measures.flat_map { |measure| note_events(measure).map { |event| event.merge(measure: measure["number"].to_i) } }
  tab_events = events.select { |event| event[:staff] == "2" }
  chosen = tab_events.empty? ? events : tab_events
  notes = chosen.filter_map do |event|
    string = event[:node].at_xpath("./string|./notations/technical/string")&.text
    next if string.nil?

    fret = event[:node].at_xpath("./fret|./notations/technical/fret")&.text || "0"
    TabNote.new(measure: event[:measure], string: string.to_i, fret: fret.to_i,
                position: snap(Rational(event[:position], divisions)))
  end
  Score.new(
    measures: measures.size,
    notes: notes,
    time_signatures: forward_fill(measures.map { |measure| time_signature(measure) }),
    tuning: MusicXmlReader.read(xml).tuning.uniq(&:first).map(&:last)
  )
end

# Note elements of one measure with their start in divisions, in document order.
def note_events(measure)
  offset = 0
  staff = "1"
  last_position = 0
  measure.element_children.each_with_object([]) do |element, events|
    case element.name
    when "note"
      staff = element.at_xpath("./staff")&.text || staff
      duration = element.at_xpath("./duration")&.text.to_i
      next if element.at_xpath("./grace")

      if element.at_xpath("./chord")
        position = last_position
      else
        position = offset
        offset += duration
      end
      last_position = position
      events << { staff: staff, node: element, position: position } unless element.at_xpath("./rest")
    when "backup"
      offset -= element.at_xpath("./duration").text.to_i
    when "forward"
      offset += element.at_xpath("./duration").text.to_i
    end
  end
end

def time_signature(measure)
  time = measure.at_xpath("./attributes/time")
  return nil unless time

  [ time.at_xpath("./beats")&.text.to_i, time.at_xpath("./beat-type")&.text.to_i ]
end

def forward_fill(values)
  current = nil
  values.map { |value| current = value || current }
end

def truth_score(entry, dir)
  case entry.fetch("truth_format")
  when "tef"
    result = Tef2.convert(dir.join(entry.fetch("truth")).binread)
    musicxml_score(result.fetch(:musicxml))
  when "gp3", "gp4", "gp5", "gpx", "gtp"
    guitar_pro_truth(dir.join(entry.fetch("truth")).sub_ext(".truth.json"))
  else
    raise "unknown truth format #{entry['truth_format']}"
  end
end

def pdf_info(bytes)
  info = PDF::Reader.new(StringIO.new(bytes)).info || {}
  [ info[:Producer]&.to_s, info[:Creator]&.to_s ]
rescue StandardError
  [ nil, nil ]
end

# Raster recognition adds warnings that the vector path never produces.
def recognized_path(score)
  Array(score[:warnings]).any? { |warning| warning.start_with?("Raster PDF") } ? "raster" : "vector"
end

def recognize(bytes, name)
  score = Tef2::PdfRecognizer.recognize(bytes, filename: name)
  path = recognized_path(score)
  [ musicxml_score(Tef2::PdfMusicxmlBuilder.build(score)), path ]
end

def intersection(left, right)
  left.sum { |key, count| [ count, right.fetch(key, 0) ].min }
end

# Per measure: a tally of the keyed notes.
def index_notes(notes, key)
  notes.group_by(&:measure).transform_values { |list| list.map(&key).tally }
end

def subtract(left, right)
  left.filter_map { |key, count| [ key, count - right.fetch(key, 0) ] if count > right.fetch(key, 0) }
end

def compare(truth, pdf)
  content_t = index_notes(truth.notes, CONTENT_KEY)
  content_p = index_notes(pdf.notes, CONTENT_KEY)
  matched_at = ->(shift) { (1..truth.measures).sum { |m| intersection(content_t.fetch(m, {}), content_p.fetch(m + shift, {})) } }
  offset = OFFSETS.max_by { |shift| [ matched_at.call(shift), -shift.abs ] }
  # Diagnostic only: a wider shift, for PDFs that open with empty measures.
  wide_offset = WIDE_OFFSETS.max_by { |shift| [ matched_at.call(shift), -shift.abs ] }
  timed_t = index_notes(truth.notes, TIMED_KEY)
  timed_p = index_notes(pdf.notes, TIMED_KEY)

  matched = 0
  timed = 0
  exact = 0
  missing = Hash.new(0)
  (1..truth.measures).each do |m|
    tc = content_t.fetch(m, {})
    pc = content_p.fetch(m + offset, {})
    matched += intersection(tc, pc)
    timed += intersection(timed_t.fetch(m, {}), timed_p.fetch(m + offset, {}))
    exact += 1 if timed_t.fetch(m, {}) == timed_p.fetch(m + offset, {})
    subtract(tc, pc).each { |key, count| missing[key.first] += count }
  end
  extra = Hash.new(0)
  content_p.each do |m, pc|
    subtract(pc, content_t.fetch(m - offset, {})).each { |key, count| extra[key.first] += count }
  end
  ts_match = (1..truth.measures).all? { |m| truth.time_signatures[m - 1] == pdf.time_signatures[m - 1 + offset] }
  {
    "offset" => offset,
    "offset_wide" => wide_offset,
    "matched_wide" => matched_at.call(wide_offset),
    "notes_truth" => truth.notes.size,
    "notes_pdf" => pdf.notes.size,
    "matched" => matched,
    "timed" => timed,
    "exact_measures" => exact,
    "measures_truth" => truth.measures,
    "measures_pdf" => pdf.measures,
    "ts_match" => ts_match,
    "tuning_match" => truth.tuning == pdf.tuning,
    # Same pitches in any order: separates a line-order convention gap from a wrong tuning.
    "tuning_set_match" => truth.tuning.sort == pdf.tuning.sort,
    "tuning_truth" => truth.tuning,
    "tuning_pdf" => pdf.tuning,
    "missing_by_string" => missing.sort.to_h,
    "extra_by_string" => extra.sort.to_h
  }
end

# A PDF whose measure count is far off is probably another arrangement of the
# tune, so the pair says nothing about recognition and is left out of totals.
# Only when the PDF read a comparable amount of music, though: one that read
# few notes is a recognition failure (its measure count is off for that very
# reason) and stays in the totals.
def arrangement_mismatch?(truth, pdf)
  larger = [ truth.measures, pdf.measures ].max
  (truth.measures - pdf.measures).abs > 0.5 * larger && pdf.notes.size >= 0.5 * truth.notes.size
end

def evaluate(entry, dir)
  row = { "id" => entry.fetch("id"), "title" => entry["title"], "truth_format" => entry["truth_format"] }
  bytes = dir.join(entry.fetch("pdf")).binread
  row["producer"], row["creator"] = pdf_info(bytes)
  started = Process.clock_gettime(Process::CLOCK_MONOTONIC)
  begin
    pdf, path = recognize(bytes, entry.fetch("pdf"))
    row["path"] = path
    row["measures_pdf"] = pdf.measures
    row["notes_pdf"] = pdf.notes.size
  rescue StandardError => e
    row["status"] = "error"
    row["error"] = "#{e.class}: #{e.message}"
  end
  row["seconds"] = (Process.clock_gettime(Process::CLOCK_MONOTONIC) - started).round(2)
  return row if row.key?("status")

  return row.merge("status" => "ok") unless entry.key?("truth")

  begin
    truth = truth_score(entry, dir)
  rescue StandardError => e
    return row.merge("status" => "truth_error", "error" => "#{e.class}: #{e.message}")
  end
  result = row.merge(compare(truth, pdf), "status" => "ok")
  result["status"] = "arrangement_mismatch" if arrangement_mismatch?(truth, pdf)
  result
end

options = { manifest: nil, ids: nil, output_dir: nil }
OptionParser.new do |opts|
  opts.banner = "Usage: bin/rails runner script/evaluate_pdf_pairs.rb --manifest PATH --ids 1,2 --output-dir DIR"
  opts.on("--manifest PATH") { |v| options[:manifest] = Pathname(v) }
  opts.on("--ids 1,2") { |v| options[:ids] = v.split(",").map(&:to_i) }
  opts.on("--output-dir DIR") { |v| options[:output_dir] = Pathname(v) }
end.parse!(ARGV)
abort "missing --manifest or --output-dir" unless options[:manifest] && options[:output_dir]

dir = options[:manifest].dirname
entries = JSON.parse(options[:manifest].read)
entries = entries.select { |entry| options[:ids].include?(entry["id"]) } if options[:ids]
options[:output_dir].mkpath
entries.each do |entry|
  row = evaluate(entry, dir)
  options[:output_dir].join("#{entry.fetch('id')}.json").write(JSON.pretty_generate(row) + "\n")
  puts "#{entry.fetch('id')} #{row['status']} #{row['seconds']}s"
end
