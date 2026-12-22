# 멤버 순서 정리(sync)와 졸업 처리(graduate). GitHub Actions가 실행합니다.
require 'yaml'
require 'json'
require 'date'
Encoding.default_external = 'UTF-8'

ORDER  = '_data/member_order.yml'
ALUMNI = '_data/alumni.yml'
GROUPS = %w[postdoc phd ms intern parttime]

def load(path)
  File.exist?(path) ? (YAML.safe_load(File.read(path), aliases: true) || {}) : {}
end

def save(path, data)
  File.write(path, YAML.dump(data, line_width: -1).sub(/\A---\s*\n/, ''))
end

def front(path)
  text = File.read(path, encoding: 'bom|utf-8')
  YAML.safe_load(text[/\A---\s*\n(.*?)\n---\s*$/m, 1].to_s, permitted_classes: [Date, Time], aliases: true) || {}
end

def message(text)
  File.write(ENV.fetch('MESSAGE_FILE'), text + "\n") if ENV['MESSAGE_FILE']
  puts text
end

# 새 멤버는 자기 묶음의 맨 뒤에 넣고, 없어진 사람은 빼고, 이름과 묶음이 바뀌었으면 맞춥니다.
def sync
  people = Dir['_members/*.md'].sort.map do |f|
    d = front(f)
    { 'id' => File.basename(f, '.md'), 'name' => d['title'].to_s, 'group' => d['group'].to_s }
  end
  old  = load(ORDER)
  used = []
  now  = GROUPS.to_h do |g|
    rows = (old[g].is_a?(Array) ? old[g] : []).filter_map do |row|
      next unless row.is_a?(Hash)
      p = people.find { |x| x['id'] == row['id'] } || people.find { |x| x['name'] == row['name'] && !x['name'].empty? }
      next if p.nil? || p['group'] != g || used.include?(p['id'])
      used << p['id']
      { 'name' => p['name'], 'id' => p['id'] }
    end
    [g, rows]
  end
  people.sort_by { |p| p['name'].downcase }.each do |p|
    next if used.include?(p['id']) || !now.key?(p['group'])
    now[p['group']] << { 'name' => p['name'], 'id' => p['id'] }
  end
  return if now == GROUPS.to_h { |g| [g, old[g] || []] }
  save(ORDER, now)
  message('Tidy member order')
end

# "Fall 2025" → [2025, 2]. 시기를 알 수 없으면 nil
def term(text)
  year = text.to_s[/\d{4}/] or return nil
  [year.to_i, text =~ /fall|autumn|가을|후기/i ? 2 : 1]
end

def graduate
  payload = JSON.parse(ENV.fetch('PAYLOAD'))
  path = payload.dig('context', 'path').to_s
  abort("멤버 파일이 아닙니다: #{path}") unless path.match?(%r{\A_members/[^/]+\.md\z})
  unless File.file?(path)
    puts '이미 옮겨졌거나 지워진 멤버입니다.'
    return
  end
  inputs = payload['inputs'] || {}
  clean  = ->(key) { inputs[key].to_s.gsub(/\s+/, ' ').strip[0, 200] }
  name   = front(path)['title'].to_s.strip
  abort('이름이 비어 있습니다.') if name.empty?
  abort('졸업생 구분을 골라 주세요.') if clean['group'].empty?

  alumni = load(ALUMNI)
  groups = (alumni['groups'] ||= [])
  group  = groups.find { |g| g['title'] == clean['group'] }
  groups << (group = { 'title' => clean['group'] }) unless group
  people = (group['people'] ||= [])

  entry = { 'name' => name, 'year' => clean['year'], 'now' => clean['now'] }.reject { |_, v| v.empty? }
  if (same = people.find { |p| p['name'].to_s.casecmp?(name) })
    same.merge!(entry)
  else
    # 최근 졸업생이 위로 오도록: 더 먼저 졸업했거나 시기가 없는 첫 사람 앞에 넣습니다. 시기를 비웠으면 맨 위에.
    mine = term(entry['year'])
    at = people.index { |p| (t = term(p['year'])).nil? || (mine && (t <=> mine) == -1) }
    people.insert(mine.nil? ? 0 : (at || people.size), entry)
  end
  save(ALUMNI, alumni)
  File.delete(path)
  sync
  message("Move #{name} to alumni")
end

ARGV[0] == 'graduate' ? graduate : sync
