#!/usr/bin/env ruby
# frozen_string_literal: true

# Copies PDF/truth pairs from a private catalog into ignored tmp/pdf-pairs/
# so the Rails container (which mounts only the project) can read them.
# Writes <out>/<source>/<id>.pdf, <id>.<truth ext> and manifest.json.
#
# Usage: ruby script/stage_pdf_pairs.rb --catalog PATH --root DIR --source NAME [options]
#        ruby script/stage_pdf_pairs.rb --pdf-dir DIR --source NAME            (survey, no truth)
#   --catalog PATH   catalog JSON with a "tabs" list (entries with "id", "title",
#                    "author" and "files" [{format, path, status}])
#   --root DIR       folder that the catalog file paths are relative to
#   --source NAME    subfolder under --out, e.g. bh-tef
#   --truth EXTS     comma-separated truth extensions in priority order
#                    (default tef; use gp5,gpx,gp4,gp3,gtp for Guitar Pro)
#   --pdf-dir DIR    stage every *.pdf in DIR without truth; ids are 1-based
#                    in sorted filename order
#   --out DIR        default tmp/pdf-pairs (run from the main checkout)

require "json"
require "fileutils"
require "optparse"
require "pathname"

options = { out: "tmp/pdf-pairs", truth: %w[tef], catalog: nil, root: nil, source: nil, pdf_dir: nil }
OptionParser.new do |opts|
  opts.banner = "Usage: ruby script/stage_pdf_pairs.rb --catalog PATH --root DIR --source NAME [options]"
  opts.on("--catalog PATH") { |v| options[:catalog] = Pathname(v) }
  opts.on("--root DIR") { |v| options[:root] = Pathname(v) }
  opts.on("--source NAME") { |v| options[:source] = v }
  opts.on("--truth EXTS") { |v| options[:truth] = v.split(",").map(&:downcase) }
  opts.on("--out DIR") { |v| options[:out] = v }
  opts.on("--pdf-dir DIR") { |v| options[:pdf_dir] = Pathname(v) }
end.parse!

abort "missing --source" if options[:source].nil?
abort "use either --pdf-dir or --catalog with --root" if options[:pdf_dir].nil? == options[:catalog].nil?
abort "--catalog needs --root" if options[:catalog] && options[:root].nil?

def ext_of(file)
  File.extname(file["path"].to_s).delete_prefix(".").downcase
end

# Returns [pdf_file, truth_file] for the first matching pair in the entry, or nil.
def pick_pair(entry, truth_exts)
  files = entry.fetch("files", []).select { |file| file["status"] == "downloaded" }
  pdf = files.find { |file| ext_of(file) == "pdf" }
  truth = truth_exts.lazy.filter_map { |ext| files.find { |file| ext_of(file) == ext } }.first
  [ pdf, truth ] if pdf && truth
end

def stage_pdf_only(pdf_dir, source_dir)
  pdf_dir.glob("*.pdf").sort.each_with_index.map do |pdf, index|
    name = "#{index + 1}.pdf"
    FileUtils.cp(pdf, source_dir.join(name))
    { "id" => index + 1, "title" => pdf.basename(".pdf").to_s, "pdf" => name }
  end
end

def stage_pairs(catalog_path, root, source_dir, truth_exts)
  JSON.parse(catalog_path.read).fetch("tabs").filter_map do |entry|
    pdf_file, truth_file = pick_pair(entry, truth_exts)
    next unless pdf_file && truth_file

    id = entry.fetch("id")
    truth_ext = ext_of(truth_file)
    pdf_name = "#{id}.pdf"
    truth_name = "#{id}.#{truth_ext}"
    FileUtils.cp(root.join(pdf_file["path"]), source_dir.join(pdf_name))
    FileUtils.cp(root.join(truth_file["path"]), source_dir.join(truth_name))
    {
      "id" => id,
      "title" => entry["title"],
      "author" => entry["author"],
      "truth_format" => truth_ext,
      "pdf" => pdf_name,
      "truth" => truth_name
    }
  end
end

source_dir = Pathname(options[:out]).join(options[:source])
FileUtils.mkdir_p(source_dir)
manifest = if options[:pdf_dir]
  stage_pdf_only(options[:pdf_dir], source_dir)
else
  stage_pairs(options[:catalog], options[:root], source_dir, options[:truth])
end

source_dir.join("manifest.json").write(JSON.pretty_generate(manifest) + "\n")
puts "staged #{manifest.size} entries into #{source_dir}"
