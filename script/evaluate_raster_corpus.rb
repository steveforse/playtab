# frozen_string_literal: true

# Measures the scanned-PDF pipeline on the private Brainjo corpus. Each
# vector PDF from tmp/pdf-corpus/manifest.json is rendered to a 200-DPI
# grayscale image-only PDF (cached in tmp/raster-eval/), recognized as a
# scan, and compared with the vector recognition of the same PDF.
#
# Usage: bin/rails runner script/evaluate_raster_corpus.rb
#   IDS=1,2,3  only these manifest ids (default: every 18th entry)
#
# Reports per file and overall: notes whose measure, string and fret match
# (content), those also at the same position (timing), measures that match
# exactly, and time signatures. Private sources and scans stay in tmp/.

require "json"
require "open3"
require "tef2/pdf_recognizer"
require "tef2/pdf_raster_recognizer"
manifest = JSON.parse(File.read("tmp/pdf-corpus/manifest.json"))
ids = (ENV["IDS"] || "").split(",").map(&:to_i)
ids = manifest.each_slice(18).map(&:first).map { |e| e["id"] } if ids.empty?
dir = "tmp/raster-eval"
totals = Hash.new(0)
ids.each do |id|
  entry = manifest.find { |e| e["id"] == id }
  src = entry["pdf_source"].sub("/mnt/h", "/h")
  src = "tmp/pdf-corpus/pdf/%03d.pdf" % id if File.exist?("tmp/pdf-corpus/pdf/%03d.pdf" % id)
  next puts("#{id} missing") unless File.exist?(src)
  scan = "#{dir}/%03d-scan.pdf" % id
  unless File.exist?(scan)
    Open3.capture3("pdftoppm", "-r", "200", "-gray", "-png", src, "#{dir}/%03d-p" % id)
    pngs = Dir["#{dir}/%03d-p*.png" % id].sort
    Open3.capture3("magick", *pngs, "-units", "PixelsPerInch", "-density", "200", scan)
    pngs.each { |p| File.delete(p) }
  end
  begin
    vector = Tef2::PdfRecognizer.recognize(File.binread(src), filename: "v.pdf")
    raster = Tef2::PdfRecognizer.recognize(File.binread(scan), filename: "s.pdf")
  rescue => e
    puts "#{id} error #{e.message[0, 80]}"; totals[:errors] += 1; next
  end
  key = ->(n) { [ n[:measure], n[:string], n[:fret] ] }
  vpos = vector[:notes].group_by(&key).transform_values { |l| l.map { |n| n[:position] }.sort }
  content = timing = 0
  raster[:notes].group_by(&key).each do |k, l|
    next unless vpos[k]
    matched = [ l.length, vpos[k].length ].min
    content += matched
    timing += (l.map { |n| n[:position] }.sort & vpos[k]).length
  end
  measures_ok = vector[:notes].group_by { |n| n[:measure] }.count do |m, l|
    r = raster[:notes].select { |n| n[:measure] == m }
    r.map { |n| [ n[:position], n[:string], n[:fret] ] }.sort == l.map { |n| [ n[:position], n[:string], n[:fret] ] }.sort
  end
  vm = vector[:notes].map { |n| n[:measure] }.uniq.length
  totals[:vector] += vector[:notes].length; totals[:raster] += raster[:notes].length
  totals[:content] += content; totals[:timing] += timing; totals[:measures] += vm; totals[:measures_ok] += measures_ok
  ts = ->(x) { x[:time_signature].values.join("/") }
  totals[:ts_ok] += 1 if ts.(vector) == ts.(raster)
  diagram_key = ->(d) { [ d[:name], d[:strings] ] }
  vector_diagrams = vector[:chord_diagrams].index_by(&diagram_key)
  raster_diagrams = raster[:chord_diagrams].index_by(&diagram_key)
  diagrams_ok = vector_diagrams.keys.count { |key| raster_diagrams[key] }
  # Raster diagrams with no vector match are false positives. Of the vector
  # diagrams that are missed, one whose name is read but whose strings differ
  # is counted apart from one with no same-name raster diagram at all.
  diagrams_extra = raster_diagrams.keys.count { |key| !vector_diagrams[key] }
  missed = vector_diagrams.keys.reject { |key| raster_diagrams[key] }
  unmatched_raster_names = raster_diagrams.keys.reject { |key| vector_diagrams[key] }.map(&:first)
  diagrams_differ = missed.count { |key| unmatched_raster_names.include?(key.first) }
  totals[:diagrams] += vector_diagrams.size; totals[:diagrams_ok] += diagrams_ok
  totals[:diagrams_extra] += diagrams_extra; totals[:diagrams_differ] += diagrams_differ
  totals[:files] += 1
  puts format("%3d ts %s/%s m %d/%d notes v%4d r%4d content %4d timing %4d measures %3d/%3d diagrams %d/%d %s extra %d differ %d", id, ts.(vector), ts.(raster), vector[:measures], raster[:measures], vector[:notes].length, raster[:notes].length, content, timing, measures_ok, vm, diagrams_ok, vector_diagrams.size, entry["key"].last, diagrams_extra, diagrams_differ)
end
puts totals.inspect
puts format("content %.1f%% timing-of-content %.1f%% exact measures %.1f%% diagrams %d/%d extra %d differ %d", 100.0 * totals[:content] / totals[:vector], 100.0 * totals[:timing] / [ totals[:content], 1 ].max, 100.0 * totals[:measures_ok] / [ totals[:measures], 1 ].max, totals[:diagrams_ok], totals[:diagrams], totals[:diagrams_extra], totals[:diagrams_differ])
