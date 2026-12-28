# How to run pipeline

```Shell
cd pipeline
python -m venv .venv
source .venv/Scripts/activate
pip install -r requirements.txt
```

Scrape posts:

```Shell
python -m retrieval.cli run --site <your_site> [--limit N]
```

Available site:

```Shell
python -m retrieval.cli list-sites
```

Extract posts:

```Shell
python -m extraction.cli extract [--limit N]
```

# To do 

- [ ] If modified time of the same posts are different then retrieve the new post. Not sure after this how are they handled. 
- [ ] Application posts have interestingly good amount of edge cases. 

# Output: 
- `discovered`: Number of posts discovered from the site ( HTML, WordPress API, Sitemap etc. ) in window of 14 days.
- `candidates`: Number of posts that are eligible for retrieval ( filtered from `discovered`).
- `new`: Number of posts that do not already exist in the database ( filtered from `candidates`).
- `fetched`: Number of posts that are successfully fetched ( filtered from `new`).
- `parsed_ok`: Number of posts that are parsed and is a post ( filtered from `fetched`).
- `not_post`: Number of posts that are parsed but missing required fields ( filtered from `fetched`).
- `errors`: Number of posts that are failed 
