# frozen_string_literal: true

# Records what the PDF recognizers return for a set of private corpus files, so
# a change to the pipeline can be checked for identical output. Run one file
# per process (the driver times each process):
#
#   PDF_SNAPSHOT_NO_TIMEOUT=1 bin/rails runner script/pdf_snapshot.rb record OUT_DIR FILE
#   bin/rails runner script/pdf_snapshot.rb diff DIR_A DIR_B
#
# `record` writes OUT_DIR/<name>.json: the recognizer's result with every hash
# key sorted, or {"error": message} when recognition raises. `diff` lists the
# JSON files that differ between two folders (or that exist in only one).
# Corpus files stay in tmp/ and are never committed.

require "json"
require "fileutils"
require "timeout"
require "tef2/pdf_recognizer"

# Under heavy machine load a scan can pass the recognizer's own time limit, and
# its output would then depend on load. With PDF_SNAPSHOT_NO_TIMEOUT set, the
# limits are not applied so every run recognizes the same way.
if ENV["PDF_SNAPSHOT_NO_TIMEOUT"]
  Timeout.singleton_class.prepend(Module.new do
    def timeout(seconds, *_klass_and_message) = yield(seconds)
  end)
end

def deep_sort(value)
  case value
  when Hash then value.sort_by { |key, _| key.to_s }.to_h { |key, item| [ key.to_s, deep_sort(item) ] }
  when Array then value.map { |item| deep_sort(item) }
  when Symbol then value.to_s
  else value
  end
end

command, *args = ARGV
case command
when "record"
  out_dir, file = args
  FileUtils.mkdir_p(out_dir)
  name = File.basename(file, ".pdf")
  started = Process.clock_gettime(Process::CLOCK_MONOTONIC)
  result =
    begin
      data = File.binread(file)
      deep_sort(Tef2::PdfRecognizer.recognize(data, filename: File.basename(file)))
    rescue StandardError => e
      { error: "#{e.class}: #{e.message}" }
    end
  puts format("recognize_seconds %.2f", Process.clock_gettime(Process::CLOCK_MONOTONIC) - started)
  File.write(File.join(out_dir, "#{name}.json"), JSON.pretty_generate(result) + "\n")
  puts "#{name}: #{result.key?(:error) || result.key?("error") ? 'error' : 'ok'}"
when "diff"
  dir_a, dir_b = args
  names = (Dir.children(dir_a) + Dir.children(dir_b)).uniq.grep(/\.json\z/).sort
  differing = names.reject do |name|
    a = File.join(dir_a, name)
    b = File.join(dir_b, name)
    File.file?(a) && File.file?(b) && File.read(a) == File.read(b)
  end
  differing.each { |name| puts "DIFFERS #{name}" }
  puts "#{names.length} files compared, #{differing.length} differ"
else
  abort "usage: pdf_snapshot.rb record OUT_DIR FILE | diff DIR_A DIR_B"
end
